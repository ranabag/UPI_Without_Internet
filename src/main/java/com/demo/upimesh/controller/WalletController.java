package com.demo.upimesh.controller;

import com.demo.upimesh.crypto.HybridCryptoService;
import com.demo.upimesh.model.*;
import com.demo.upimesh.service.*;
import java.math.BigDecimal;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/demo/payments")
public class WalletController {
    private final DemoService demo;
    private final MeshSimulatorService mesh;
    private final HybridCryptoService crypto;
    private final BridgeIngestionService bridge;
    private final AccountRepository accounts;
    private final TransactionRepository ledger;

    public WalletController(DemoService demo, MeshSimulatorService mesh, HybridCryptoService crypto,
            BridgeIngestionService bridge, AccountRepository accounts, TransactionRepository ledger) {
        this.demo = demo;
        this.mesh = mesh;
        this.crypto = crypto;
        this.bridge = bridge;
        this.accounts = accounts;
        this.ledger = ledger;
    }

    public record Transfer(String sender, String receiver, BigDecimal amount) {}

    // This simulator has one shared, in-memory mesh. Serialize wallet transfers so
    // two visitors cannot start the same request or race a balance update here.
    @PutMapping("/{id}")
    public synchronized Transaction pay(@PathVariable UUID id, @RequestBody Transfer request) throws Exception {
        if (request.sender() == null || request.receiver() == null || request.sender().equals(request.receiver())
                || !accounts.existsById(request.sender()) || !accounts.existsById(request.receiver())
                || request.amount() == null || request.amount().signum() <= 0
                || request.amount().stripTrailingZeros().scale() > 2 || request.amount().precision() > 17
                || request.amount().compareTo(new BigDecimal("99999999999999999")) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid demo transfer");
        }

        String packetId = id.toString();
        MeshPacket packet = mesh.getDevice("phone-alice").getPacket(packetId);
        if (packet == null) {
            packet = demo.createPacket(request.sender(), request.receiver(), request.amount(), "1234", 5);
            packet.setPacketId(packetId);
            mesh.inject("phone-alice", packet);
        } else {
            PaymentInstruction original = crypto.decrypt(packet.getCiphertext());
            if (!request.sender().equals(original.getSenderVpa()) || !request.receiver().equals(original.getReceiverVpa())
                    || request.amount().compareTo(original.getAmount()) != 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Payment reference already used");
            }
        }
        String hash = crypto.hashCiphertext(packet.getCiphertext());
        var previous = ledger.findByPacketHash(hash);
        if (previous.isPresent()) return previous.get();

        mesh.gossipOnce();
        for (var upload : mesh.collectBridgeUploads()) {
            if (packetId.equals(upload.packet().getPacketId())) {
                bridge.ingest(upload.packet(), upload.bridgeNodeId(), 5 - upload.packet().getTtl());
                break;
            }
        }
        return ledger.findByPacketHash(hash).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Settlement could not be confirmed"));
    }
}
