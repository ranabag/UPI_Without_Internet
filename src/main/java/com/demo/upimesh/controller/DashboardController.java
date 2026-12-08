package com.demo.upimesh.controller;

import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class DashboardController {

    @GetMapping("/")
    public String home() {
        return new ClassPathResource("static/experience.html").exists()
                ? "forward:/experience.html" : "dashboard";
    }

    @GetMapping("/demo")
    public String simulator() {
        return "dashboard";
    }
}
