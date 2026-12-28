package pt.spendwise.api.supabase;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.stereotype.Repository;
import org.springframework.web.client.RestClientResponseException;
import pt.spendwise.api.debt.Debt;
import pt.spendwise.api.debt.DebtPerson;
import pt.spendwise.api.debt.DebtRepository;
import pt.spendwise.api.debt.DebtsUnavailableException;
import pt.spendwise.api.debt.RecordDebtPaymentRequest;
import pt.spendwise.api.debt.RecordDebtPersonPaymentRequest;
import pt.spendwise.api.debt.SaveDebtPersonRequest;
import pt.spendwise.api.debt.SaveDebtRequest;

@Repository
public class SupabaseDebtRepository implements DebtRepository {

    /** What the Data API answers when a function does not exist. */
    private static final String FUNCTION_NOT_FOUND = "PGRST202";
    private static final ParameterizedTypeReference<List<Debt>> DEBTS = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<List<DebtPerson>> PEOPLE = new ParameterizedTypeReference<>() {};
    private static final ParameterizedTypeReference<UUID> ID = new ParameterizedTypeReference<>() {};

    private final SupabaseDataApiClient dataApiClient;

    public SupabaseDebtRepository(SupabaseDataApiClient dataApiClient) {
        this.dataApiClient = dataApiClient;
    }

    @Override
    public List<Debt> findAll() {
        return call("list_debts", Map.of(), DEBTS);
    }

    @Override
    public List<DebtPerson> findPeople() {
        return call("list_debt_people", Map.of(), PEOPLE);
    }

    @Override
    public void save(UUID debtId, SaveDebtRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("p_debt_id", debtId);
        body.put("p_direction", request.direction().name());
        body.put("p_person_name", request.personName());
        body.put("p_currency_code", request.currencyCode());
        body.put("p_amount", request.amount());
        body.put("p_incurred_on", request.incurredOn().toString());
        body.put("p_due_on", request.dueOn() == null ? null : request.dueOn().toString());
        body.put("p_note", request.note());
        call("save_debt", body, ID);
    }

    @Override
    public void delete(UUID debtId) {
        call("delete_debt", Map.of("p_debt_id", debtId), ID);
    }

    @Override
    public void recordPayment(UUID debtId, RecordDebtPaymentRequest request) {
        call("record_debt_payment", Map.of(
                "p_debt_id", debtId,
                "p_amount", request.amount(),
                "p_paid_on", request.paidOn().toString()), ID);
    }

    @Override
    public void deletePayment(UUID debtId, UUID paymentId) {
        call("delete_debt_payment", Map.of("p_debt_id", debtId, "p_payment_id", paymentId), ID);
    }

    @Override
    public void savePerson(UUID personId, SaveDebtPersonRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("p_person_id", personId);
        body.put("p_name", request.name());
        call("save_debt_person", body, ID);
    }

    @Override
    public void deletePerson(UUID personId) {
        call("delete_debt_person", Map.of("p_person_id", personId), ID);
    }

    @Override
    public void recordPersonPayment(UUID personId, RecordDebtPersonPaymentRequest request) {
        call("record_debt_person_payment", Map.of(
                "p_person_id", personId,
                "p_direction", request.direction().name(),
                "p_currency_code", request.currencyCode(),
                "p_amount", request.amount(),
                "p_paid_on", request.paidOn().toString()), ID);
    }

    private <T> T call(String function, Map<String, Object> body, ParameterizedTypeReference<T> type) {
        try {
            return dataApiClient.callFunction(function, body, type);
        } catch (RestClientResponseException exception) {
            if (exception.getResponseBodyAsString().contains(FUNCTION_NOT_FOUND)) {
                throw new DebtsUnavailableException(exception);
            }
            throw exception;
        }
    }
}
