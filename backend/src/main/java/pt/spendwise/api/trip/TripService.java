package pt.spendwise.api.trip;

import java.net.URI;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import pt.spendwise.api.profile.ProfileRepository;
import pt.spendwise.api.supabase.SupabaseDataApiClient;

@Service
public class TripService {
    private static final ParameterizedTypeReference<Object> RESULT = new ParameterizedTypeReference<>() {};
    private final SupabaseDataApiClient client;
    private final ProfileRepository profiles;
    private final URI invitationBase;

    public TripService(SupabaseDataApiClient client, ProfileRepository profiles,
            @Value("${spendwise.invitation.base-url:http://localhost:8081/invitations/accept}") String invitationBase) {
        this.client = client;
        this.profiles = profiles;
        this.invitationBase = URI.create(invitationBase).resolve("/trips/accept");
    }

    public Object operate(TripOperationRequest request) {
        try {
            Object result = callWithProfile(request);
            if (request.action() == TripOperationRequest.Action.invite && result instanceof Map<?, ?> data
                    && data.get("token") instanceof String token && token.matches("[0-9a-f]{64}")) {
                return Map.of("url", invitationBase + "#token=" + token);
            }
            return result;
        } catch (RestClientResponseException exception) {
            String body = exception.getResponseBodyAsString();
            if (exception.getStatusCode().value() == 401 || exception.getStatusCode().value() == 403
                    || body.contains("42501")) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Trip access denied");
            }
            if (body.contains("22023") || body.contains("22P02") || body.contains("22007")
                    || body.contains("23505") || body.contains("23514") || body.contains("23503")) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Trip operation is invalid");
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Trip operation could not be completed");
        }
    }

    /**
     * Trips need a profile, but one only exists once account settings were saved. The database creates it since
     * 20261224103900; this does the same where that migration is not applied yet.
     */
    private Object callWithProfile(TripOperationRequest request) {
        try {
            return call(request);
        } catch (RestClientResponseException exception) {
            if (!exception.getResponseBodyAsString().contains("Authentication required")
                    || !profiles.createCurrentIfMissing()) {
                throw exception;
            }
            return call(request);
        }
    }

    private Object call(TripOperationRequest request) {
        return client.callFunction("trip_operation", Map.of(
                "p_action", request.action().name(), "p", request.payload()), RESULT);
    }
}
