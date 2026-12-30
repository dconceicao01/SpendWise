package pt.spendwise.api.bank;

import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import pt.spendwise.api.bank.EnableBankingClient.AccountNumber;
import pt.spendwise.api.bank.EnableBankingClient.Amount;
import pt.spendwise.api.bank.EnableBankingClient.Party;
import pt.spendwise.api.bank.EnableBankingClient.Transaction;

import static org.assertj.core.api.Assertions.assertThat;

class BankTransactionReaderTest {

    private static final LocalDate DAY = LocalDate.of(2026, 12, 29);

    private final BankTransactionReader reader = new BankTransactionReader(TestKeys.credentials());

    @ParameterizedTest
    @CsvSource({
            "COMPRA CONTINENTE BOM DIA 4821****,Continente Bom Dia",
            "COMPRAS C.DEB GALP LISBOA,Galp Lisboa",
            "TRF MB WAY DE TIAGO REIS,TRF MB WAY de Tiago Reis",
            "Pizzaria Bella,Pizzaria Bella",
            "PAGAMENTO,Pagamento",
            "12345678,12345678"})
    void makesTheBanksTextReadable(String text, String expected) {
        assertThat(BankTransactionReader.readable(text)).isEqualTo(expected);
    }

    @Test
    void readsTheOtherSideOfEachTransaction() {
        var rows = reader.read(List.of(
                transaction("a", "DBIT", "12.50", "Worten", "Rui", "PT50 0002", null, "BOOK"),
                transaction("b", "CRDT", "15.00", "Rui", "Tiago", null, "PT50 0009", "BOOK")));

        assertThat(rows).extracting(BankTransactionReader.Row::direction).containsExactly("OUT", "IN");
        assertThat(rows).extracting(BankTransactionReader.Row::counterparty).containsExactly("Worten", "Tiago");
        assertThat(rows.getFirst().amount()).isEqualByComparingTo("12.5");
        assertThat(rows.getFirst().occurredOn()).isEqualTo(DAY);
        assertThat(rows.getFirst().counterpartyKey())
                .isEqualTo(TestKeys.credentials().fingerprint("pt500002")).doesNotContain("0002PT");
    }

    @Test
    void leavesOutWhatIsNotBookedOrHasNoAmount() {
        assertThat(reader.read(List.of(
                transaction("a", "DBIT", "12.50", "Worten", null, null, null, "PDNG"),
                transaction("b", "DBIT", "x", "Worten", null, null, null, "BOOK"),
                transaction("c", "DBIT", "0", "Worten", null, null, null, "BOOK")))).isEmpty();
    }

    @Test
    void identifiesEqualTransactionsWithoutAReferenceByTheirOrder() {
        Transaction coffee = transaction(null, "DBIT", "1.00", "Café", null, null, null, "BOOK");

        var first = reader.read(List.of(coffee, coffee));
        var again = reader.read(List.of(coffee, coffee));

        assertThat(first).extracting(BankTransactionReader.Row::entryKey).doesNotHaveDuplicates()
                .containsExactlyElementsOf(again.stream().map(BankTransactionReader.Row::entryKey).toList());
    }

    @Test
    void recognisesCash() {
        assertThat(reader.read(List.of(
                transaction("a", "DBIT", "40", "LEVANTAMENTO ATM", null, null, null, "BOOK"),
                transaction("b", "DBIT", "40", "Worten", null, null, null, "BOOK"))))
                .extracting(BankTransactionReader.Row::isCash).containsExactly(true, false);
    }

    private static Transaction transaction(String reference, String direction, String amount, String creditor,
            String debtor, String creditorIban, String debtorIban, String status) {
        return new Transaction(reference, null, new Amount("EUR", amount), new Party(creditor),
                new AccountNumber(creditorIban), new Party(debtor), new AccountNumber(debtorIban), null, direction,
                status, DAY.plusDays(1), DAY.plusDays(1), DAY, List.of("ref"));
    }
}
