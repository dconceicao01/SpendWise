package pt.spendwise.api.bank;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HexFormat;
import java.util.Locale;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** The application's identity at Enable Banking. Without it, connecting a bank is unavailable. */
@Component
public class EnableBankingCredentials {

    private static final long TOKEN_SECONDS = 600;

    private final String applicationId;
    private final PrivateKey privateKey;

    public EnableBankingCredentials(
            @Value("${ENABLE_BANKING_APPLICATION_ID:}") String applicationId,
            @Value("${ENABLE_BANKING_PRIVATE_KEY:}") String privateKey) {
        this.applicationId = applicationId.strip();
        this.privateKey = privateKey.isBlank() ? null : parse(privateKey);
    }

    public boolean areConfigured() {
        return privateKey != null && !applicationId.isEmpty();
    }

    String token() {
        Instant now = Instant.now();
        SignedJWT jwt = new SignedJWT(
                new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(applicationId).build(),
                new JWTClaimsSet.Builder()
                        .issuer("enablebanking.com")
                        .audience("api.enablebanking.com")
                        .issueTime(Date.from(now))
                        .expirationTime(Date.from(now.plusSeconds(TOKEN_SECONDS)))
                        .build());
        try {
            jwt.sign(new RSASSASigner(privateKey));
        } catch (JOSEException exception) {
            throw new IllegalStateException("The Enable Banking key cannot sign", exception);
        }
        return jwt.serialize();
    }

    /** Lets two account numbers be compared without storing either of them. */
    String fingerprint(String accountNumber) {
        try {
            byte[] secret = MessageDigest.getInstance("SHA-256").digest(privateKey.getEncoded());
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            String normalized = accountNumber.replaceAll("\\s", "").toUpperCase(Locale.ROOT);
            return HexFormat.of().formatHex(mac.doFinal(normalized.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Account numbers cannot be compared", exception);
        }
    }

    /** Accepts the downloaded .pem file, also when its line breaks were lost or written as "\n". */
    private static PrivateKey parse(String pem) {
        String base64 = pem.replace("\\n", "").replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
        try {
            return KeyFactory.getInstance("RSA")
                    .generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(base64)));
        } catch (GeneralSecurityException | IllegalArgumentException exception) {
            // The cause could quote the key.
            throw new IllegalStateException("ENABLE_BANKING_PRIVATE_KEY is not a PKCS#8 RSA private key");
        }
    }
}
