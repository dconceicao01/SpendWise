package pt.spendwise.api.debt;

import java.util.List;
import java.util.UUID;

/** Every method throws {@link DebtsUnavailableException} while the database does not support debts. */
public interface DebtRepository {

    List<Debt> findAll();

    List<DebtPerson> findPeople();

    /** Records a new debt when {@code debtId} is null. */
    void save(UUID debtId, SaveDebtRequest request);

    void delete(UUID debtId);

    void recordPayment(UUID debtId, RecordDebtPaymentRequest request);

    /** Removing part of a joint payment removes all of it. */
    void deletePayment(UUID debtId, UUID paymentId);

    /** Adds a person when {@code personId} is null. */
    void savePerson(UUID personId, SaveDebtPersonRequest request);

    /** Also deletes the person's debts and payments. */
    void deletePerson(UUID personId);

    void recordPersonPayment(UUID personId, RecordDebtPersonPaymentRequest request);
}
