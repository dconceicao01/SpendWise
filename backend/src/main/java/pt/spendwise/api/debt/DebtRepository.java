package pt.spendwise.api.debt;

import java.util.List;
import java.util.UUID;

/** Every method throws {@link DebtsUnavailableException} while the database does not support debts. */
public interface DebtRepository {

    List<Debt> findAll();

    /** Records a new debt when {@code debtId} is null. */
    void save(UUID debtId, SaveDebtRequest request);

    void delete(UUID debtId);

    void recordPayment(UUID debtId, RecordDebtPaymentRequest request);

    void deletePayment(UUID debtId, UUID paymentId);
}
