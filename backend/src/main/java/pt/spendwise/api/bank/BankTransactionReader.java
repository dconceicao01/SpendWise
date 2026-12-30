package pt.spendwise.api.bank;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;

/** Turns what each bank writes in its own way into what SpendWise keeps. */
@Component
class BankTransactionReader {

    private static final Pattern CASH_TEXT = Pattern.compile(
            "\\b(LEVANTAMENTO|LEV\\.? (ATM|MB)|CASH WITHDRAWAL|ATM WITHDRAWAL)\\b", Pattern.CASE_INSENSITIVE);
    /** What banks put before the name of the shop. */
    private static final Pattern PREFIX = Pattern.compile(
            "^(COMPRAS?( C\\.? ?DEB(ITO)?| MB| CARTAO)?|PAGAMENTO( MB)?|PAG(TO)?\\.?)\\s+(?=\\S)",
            Pattern.CASE_INSENSITIVE);
    /** Card and reference numbers. */
    private static final Pattern LONG_NUMBER = Pattern.compile("[*X]*\\d[\\d*/.-]{3,}");
    private static final List<String> LOWER_CASE_WORDS = List.of("a", "à", "de", "da", "do", "das", "dos", "e");
    private static final Pattern INITIALS = Pattern.compile("WAY|ATM|EDP|MEO|IKEA|SA|LDA|[^AEIOUÀ-Ü]+");

    private final EnableBankingCredentials credentials;

    BankTransactionReader(EnableBankingCredentials credentials) {
        this.credentials = credentials;
    }

    List<Row> read(List<EnableBankingClient.Transaction> transactions) {
        Map<String, Integer> repeated = new HashMap<>();
        List<Row> rows = new ArrayList<>();
        for (EnableBankingClient.Transaction transaction : transactions) {
            Row row = read(transaction, repeated);
            if (row != null) {
                rows.add(row);
            }
        }
        return rows;
    }

    /** Null for what is not a finished movement of money. */
    private Row read(EnableBankingClient.Transaction source, Map<String, Integer> repeated) {
        LocalDate date = Stream.of(source.transactionDate(), source.bookingDate(), source.valueDate())
                .filter(Objects::nonNull).findFirst().orElse(null);
        BigDecimal amount = amount(source);
        if (date == null || amount == null || amount.signum() == 0
                || (source.status() != null && !source.status().equals("BOOK"))) {
            return null;
        }
        // Some banks give the sign in the amount as well.
        boolean isOut = source.direction() == null ? amount.signum() < 0 : source.direction().equals("DBIT");
        EnableBankingClient.Party party = isOut ? source.creditor() : source.debtor();
        EnableBankingClient.AccountNumber number = isOut ? source.creditorAccount() : source.debtorAccount();
        String remittance = source.remittance() == null ? ""
                : source.remittance().stream().filter(Objects::nonNull).collect(Collectors.joining(" ")).strip();
        String description = source.code() == null ? null : source.code().description();
        String name = Stream.of(party == null ? null : party.name(), remittance, description)
                .filter(text -> text != null && !text.isBlank()).findFirst().orElse("Banco");
        String iban = number == null ? null : number.iban();
        return new Row(
                key(source, date, amount, isOut, name + "|" + remittance, repeated),
                isOut ? "OUT" : "IN",
                amount.abs(),
                source.amount().currency(),
                date,
                readable(name),
                iban == null || iban.isBlank() ? null : credentials.fingerprint(iban),
                isOut && isCash(source, name + " " + remittance));
    }

    private static BigDecimal amount(EnableBankingClient.Transaction source) {
        if (source.amount() == null || source.amount().amount() == null || source.amount().currency() == null) {
            return null;
        }
        try {
            return new BigDecimal(source.amount().amount());
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private static boolean isCash(EnableBankingClient.Transaction source, String text) {
        String merchant = source.merchantCategoryCode();
        String code = source.code() == null ? "" : source.code().code() + " " + source.code().subCode();
        return "6010".equals(merchant) || "6011".equals(merchant) || code.contains("CWDL")
                || CASH_TEXT.matcher(text).find();
    }

    /**
     * The bank's own reference when there is one. Otherwise its details, counting equal ones, which is stable
     * because whole days are always read.
     */
    private static String key(EnableBankingClient.Transaction source, LocalDate date, BigDecimal amount,
            boolean isOut, String text, Map<String, Integer> repeated) {
        if (source.entryReference() != null && !source.entryReference().isBlank()) {
            return "ref:" + hash(source.entryReference());
        }
        String details = String.join("|", date.toString(), amount.abs().stripTrailingZeros().toPlainString(),
                isOut ? "OUT" : "IN", text);
        return "txt:" + hash(details) + ":" + repeated.merge(details, 1, Integer::sum);
    }

    private static String hash(String text) {
        try {
            return HexFormat.of().formatHex(
                    MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** "COMPRA CONTINENTE BOM DIA 4821****" becomes "Continente Bom Dia". */
    static String readable(String text) {
        String clean = LONG_NUMBER.matcher(text).replaceAll(" ").replaceAll("\\s+", " ").strip();
        clean = PREFIX.matcher(clean).replaceFirst("");
        if (clean.isEmpty()) {
            clean = text.replaceAll("\\s+", " ").strip();
        }
        if (clean.equals(clean.toUpperCase(Locale.ROOT))) {
            clean = Arrays.stream(clean.split(" ")).map(BankTransactionReader::word).collect(Collectors.joining(" "));
        }
        return clean.length() > 120 ? clean.substring(0, 120).strip() : clean;
    }

    private static String word(String word) {
        String lower = word.toLowerCase(Locale.ROOT);
        if (LOWER_CASE_WORDS.contains(lower)) {
            return lower;
        }
        return INITIALS.matcher(word).matches() ? word : word.charAt(0) + lower.substring(1);
    }

    /** One transaction as the database receives it. */
    record Row(
            @JsonProperty("entry_key") String entryKey,
            String direction,
            BigDecimal amount,
            @JsonProperty("currency_code") String currencyCode,
            @JsonProperty("occurred_on") LocalDate occurredOn,
            String counterparty,
            @JsonProperty("counterparty_key") String counterpartyKey,
            @JsonProperty("is_cash") boolean isCash) {
    }
}
