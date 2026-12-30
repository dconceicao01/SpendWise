package pt.spendwise.api.trip;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Map;

public record TripOperationRequest(
        @NotNull Action action,
        @NotNull @Size(max = 12) Map<String, Object> payload) {
    public enum Action {
        list, get, create, invite, accept, saveExpense, link, sync, unlink, settle, transfer, removeMember,
        setDates, statistics, archive, restore, delete, leave, deleteExpense
    }
}
