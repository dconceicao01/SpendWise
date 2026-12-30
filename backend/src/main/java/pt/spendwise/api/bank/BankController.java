package pt.spendwise.api.bank;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Every change answers with the updated connections and waiting list. */
@RestController
@RequestMapping("/api/v1/bank")
public class BankController {

    /** Also permitted without a person in SecurityConfiguration: its one-time password is the protection. */
    public static final String SCHEDULED_UPDATE_PATH = "/api/v1/bank/scheduled-update";

    private final BankService service;

    public BankController(BankService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Object> overview() {
        return service.overview();
    }

    @GetMapping("/banks")
    public List<String> banks() {
        return service.bankNames();
    }

    @PostMapping("/connections")
    public Map<String, String> connect(@Valid @RequestBody ConnectBankRequest request) {
        return Map.of("url", service.connect(request));
    }

    @PostMapping("/connections/complete")
    public Map<String, Object> complete(@Valid @RequestBody CompleteBankRequest request) {
        return service.complete(request);
    }

    @PutMapping("/connections/{connectionId}/accounts")
    public Map<String, Object> saveAccounts(
            @PathVariable UUID connectionId, @Valid @RequestBody SaveBankAccountsRequest request) {
        return service.saveAccounts(connectionId, request);
    }

    @DeleteMapping("/connections/{connectionId}")
    public Map<String, Object> disconnect(@PathVariable UUID connectionId) {
        return service.disconnect(connectionId);
    }

    @PutMapping("/notices")
    public Map<String, Object> saveNotices(@Valid @RequestBody SaveBankNoticesRequest request) {
        return service.saveNotices(request);
    }

    @PostMapping("/notices/take")
    public Map<String, Object> takeNotice() {
        return service.takeNotice();
    }

    @PostMapping("/refresh")
    public Map<String, Object> refresh(@AuthenticationPrincipal Jwt person, HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        String address = forwarded == null ? request.getRemoteAddr() : forwarded.split(",")[0].strip();
        return service.refresh(UUID.fromString(person.getSubject()),
                new BankService.PersonRequest(address, request.getHeader(HttpHeaders.USER_AGENT)));
    }

    @PostMapping("/transactions/{transactionId}/answer")
    public Map<String, Object> resolve(
            @PathVariable UUID transactionId, @Valid @RequestBody ResolveBankTransactionRequest request) {
        return service.resolve(transactionId, request);
    }

    @PostMapping("/transactions/confirm")
    public Map<String, Object> confirm(@Valid @RequestBody ConfirmRequest request) {
        return service.confirm(request.ids());
    }

    @PostMapping("/scheduled-update")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void runScheduledUpdate(@Valid @RequestBody ScheduledUpdateRequest request) {
        service.runScheduledUpdate(request.token());
    }

    public record ConfirmRequest(@NotEmpty @Size(max = 200) List<@NotNull UUID> ids) {
    }

    public record ScheduledUpdateRequest(@NotBlank @Size(max = 200) String token) {
    }
}
