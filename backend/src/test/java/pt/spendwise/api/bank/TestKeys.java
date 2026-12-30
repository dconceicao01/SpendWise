package pt.spendwise.api.bank;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;

/** A key made for each test run, so that none is ever written in the repository. */
final class TestKeys {

    static final KeyPair PAIR = generate();

    private TestKeys() {
    }

    static EnableBankingCredentials credentials() {
        // As a value copied into a hosting panel, with its line breaks written out.
        return new EnableBankingCredentials("app-id", "-----BEGIN PRIVATE KEY-----\\n"
                + Base64.getEncoder().encodeToString(PAIR.getPrivate().getEncoded()) + "\\n-----END PRIVATE KEY-----");
    }

    private static KeyPair generate() {
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            return generator.generateKeyPair();
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException(exception);
        }
    }
}
