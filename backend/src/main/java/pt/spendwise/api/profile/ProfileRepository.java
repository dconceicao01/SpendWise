package pt.spendwise.api.profile;

import java.util.Optional;

public interface ProfileRepository {

    ProfileResponse findCurrent();

    Optional<ProfileResponse> updateCurrent(UpdateProfileRequest request);

    /**
     * Creates the caller's profile from the name in their token. Returns false, and changes nothing, when there is
     * already a profile or the token has no name.
     */
    boolean createCurrentIfMissing();
}
