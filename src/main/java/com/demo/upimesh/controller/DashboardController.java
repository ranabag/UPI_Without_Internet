package com.demo.upimesh.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class DashboardController {
    @GetMapping({"/", "/demo", "/experience.html"})
    public String wallet() {
        return "wallet";
    }

    @GetMapping("/lab")
    public String simulator() {
        return "dashboard";
    }
}
