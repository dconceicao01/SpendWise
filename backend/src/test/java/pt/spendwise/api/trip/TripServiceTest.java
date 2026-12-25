package pt.spendwise.api.trip;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;
import pt.spendwise.api.profile.ProfileRepository;
import pt.spendwise.api.supabase.SupabaseDataApiClient;

class TripServiceTest {
    @Test
    void createsInvitationOnConfiguredWebOriginWithoutReturningRawToken() {
        var client = mock(SupabaseDataApiClient.class);
        String token = "a".repeat(64);
        when(client.callFunction(eq("trip_operation"), any(), org.mockito.ArgumentMatchers.<ParameterizedTypeReference<Object>>any()))
                .thenReturn(Map.of("token", token));
        var service = new TripService(client, mock(ProfileRepository.class), "https://spendwise.example/invitations/accept");
        Object result = service.operate(new TripOperationRequest(TripOperationRequest.Action.invite,
                Map.of("tripId", "trip")));
        assertThat(result).isEqualTo(Map.of("url", "https://spendwise.example/trips/accept#token=" + token));
    }

    @Test
    void passesOrdinaryOperationsThrough() {
        var client = mock(SupabaseDataApiClient.class);
        when(client.callFunction(eq("trip_operation"), any(), org.mockito.ArgumentMatchers.<ParameterizedTypeReference<Object>>any()))
                .thenReturn(Map.of("id", "trip"));
        var service = new TripService(client, mock(ProfileRepository.class), "https://spendwise.example/invitations/accept");
        assertThat(service.operate(new TripOperationRequest(TripOperationRequest.Action.create,
                Map.of("name", "Holiday", "currency", "EUR")))).isEqualTo(Map.of("id", "trip"));
    }

    @Test
    void createsTheMissingProfileAndRepeatsTheOperation() {
        var client = mock(SupabaseDataApiClient.class);
        var profiles = mock(ProfileRepository.class);
        when(client.callFunction(eq("trip_operation"), any(), org.mockito.ArgumentMatchers.<ParameterizedTypeReference<Object>>any()))
                .thenThrow(refused("Authentication required"))
                .thenReturn(List.of());
        when(profiles.createCurrentIfMissing()).thenReturn(true);
        var service = new TripService(client, profiles, "https://spendwise.example/invitations/accept");
        assertThat(service.operate(new TripOperationRequest(TripOperationRequest.Action.list, Map.of())))
                .isEqualTo(List.of());
    }

    @Test
    void staysForbiddenWhenAProfileIsNotWhatIsMissing() {
        var client = mock(SupabaseDataApiClient.class);
        var profiles = mock(ProfileRepository.class);
        when(client.callFunction(eq("trip_operation"), any(), org.mockito.ArgumentMatchers.<ParameterizedTypeReference<Object>>any()))
                .thenThrow(refused("Authentication required"))
                .thenThrow(refused("Trip access denied"));
        var service = new TripService(client, profiles, "https://spendwise.example/invitations/accept");
        var request = new TripOperationRequest(TripOperationRequest.Action.get, Map.of("tripId", "trip"));

        assertThatThrownBy(() -> service.operate(request)).hasMessageContaining("403");
        verify(profiles).createCurrentIfMissing();
        assertThatThrownBy(() -> service.operate(request)).hasMessageContaining("403");
        verify(profiles, times(1)).createCurrentIfMissing();
    }

    private static HttpClientErrorException refused(String message) {
        return new HttpClientErrorException(HttpStatus.FORBIDDEN, "Forbidden", null,
                ("{\"code\":\"42501\",\"message\":\"" + message + "\"}").getBytes(), null);
    }
}
