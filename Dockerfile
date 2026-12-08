FROM node:22-bookworm-slim AS website
WORKDIR /build
COPY website/ ./
RUN npm install --no-audit --no-fund && npm run build

FROM maven:3.9-eclipse-temurin-17 AS backend
WORKDIR /build
COPY pom.xml ./
COPY src ./src
COPY --from=website /build/dist ./src/main/resources/static
RUN mvn -B package

FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=backend /build/target/upi-offline-mesh-*.jar app.jar
ENV SPRING_H2_CONSOLE_ENABLED=false
USER 10001
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
