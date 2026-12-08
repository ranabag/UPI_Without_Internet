package com.demo.upimesh;

import com.demo.upimesh.controller.WalletController;
import com.demo.upimesh.model.Account;
import com.demo.upimesh.model.AccountRepository;
import com.demo.upimesh.model.Transaction;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
class WalletWorkflowTest {
    @Autowired WalletController wallet;
    @Autowired AccountRepository accounts;

    @Test
    void retryReturnsOriginalReceiptAndRejectionPreservesBalance() throws Exception {
        String from = "flow-sender@demo", to = "flow-receiver@demo";
        accounts.save(new Account(from, "Test sender", new BigDecimal("5.00")));
        accounts.save(new Account(to, "Test receiver", BigDecimal.ZERO));
        var request = new WalletController.Transfer(from, to, new BigDecimal("1.25"));
        UUID id = UUID.randomUUID();
        var receipt = wallet.pay(id, request);
        assertEquals(Transaction.Status.SETTLED, receipt.getStatus());
        assertEquals(receipt.getId(), wallet.pay(id, request).getId());
        var excessive = new WalletController.Transfer(from, to, new BigDecimal("8.00"));
        assertThrows(ResponseStatusException.class, () -> wallet.pay(id, excessive));
        assertEquals(Transaction.Status.REJECTED, wallet.pay(UUID.randomUUID(), excessive).getStatus());
        assertEquals(new BigDecimal("3.75"), accounts.findById(from).orElseThrow().getBalance());
        assertEquals(new BigDecimal("1.25"), accounts.findById(to).orElseThrow().getBalance());
    }
}
