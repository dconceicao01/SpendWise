package pt.spendwise.api.trip;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.ParameterizedTypeReference;
import pt.spendwise.api.supabase.SupabaseDataApiClient;

class TripServiceTest {
    @Test
    void createsInvitationOnConfiguredWebOriginWithoutReturningRawToken() {
        var client = mock(SupabaseDataApiClient.class);
        String token = "a".repeat(64);
        when(client.callFunction(eq("trip_operation"), any(), org.mockito.ArgumentMatchers.<ParameterizedTypeReference<Object>>any()))
                .thenReturn(Map.of("token", token));
        var service = new TripService(client, "https://spendwise.example/invitations/accept");
        Object result = service.operate(new TripOperationRequest(TripOperationRequest.Action.invite,
                Map.of("tripId", "trip")));
        assertThat(result).isEqualTo(Map.of("url", "https://spendwise.example/trips/accept#token=" + token));
    }

    @Test
    void passesOrdinaryOperationsThrough() {
        var client = mock(SupabaseDataApiClient.class);
        when(client.callFunction(eq("trip_operation"), any(), org.mockito.ArgumentMatchers.<ParameterizedTypeReference<Object>>any()))
                .thenReturn(Map.of("id", "trip"));
        var service = new TripService(client, "https://spendwise.example/invitations/accept");
        assertThat(service.operate(new TripOperationRequest(TripOperationRequest.Action.create,
                Map.of("name", "Holiday", "currency", "EUR")))).isEqualTo(Map.of("id", "trip"));
    }
}
