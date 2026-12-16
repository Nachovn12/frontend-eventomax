<a href="http://localhost:8888/index.html">
  <img src="public/branding/eventomax/logos/eventomax-readme-banner.svg" alt="EventoMax — Portal de Operaciones" width="100%" />
</a>

> **Caso de Estudio 8 · DSY1107 — Desarrollo Cloud Native I · EFT**
>
> **Equipo:** Ignacio Valeria, Benjamín Flores y Benjamín Espinoza.

EventoMax es una plataforma B2B de producción y montaje de eventos. Centraliza las producciones, las reservas de equipamiento, los servicios contratados, la documentación operativa, la reportería en tiempo real y la auditoría distribuida.

---

## Despliegue local para la demostración — Quick Start (`1.0.1`)

**Docker Desktop + Paquete Portable (`EventoMax-Portable.zip`) · imágenes públicas Docker Hub (`nachovn114`) fijadas por digest `@sha256`**

### Requisitos previos

- **Docker Desktop** en ejecución (contenedores Linux `amd64` / WSL 2).
- **RAM asignada a Docker:** mínimo **8 GiB** (16 GB de RAM física recomendados) y 8–10 GB libres en disco.
- **Puertos locales libres:** `8888` y `8890`.
- **Conectividad saliente HTTPS/TLS:** Docker Hub (`443`, descarga anónima sin `docker login`), Microsoft Entra ID (`443`), Microsoft Graph (`443`) y Brevo SMTP (`587` STARTTLS).
- **Paquete privado autorizado:** `EventoMax-Portable.zip` guardado en `$HOME\Downloads\EventoMax-Portable.zip` (entregado únicamente por canal privado del equipo; incluye `.env.demo` y los respaldos locales de PostgreSQL y Actas PDF).

No se requiere instalar Java, Maven, Node.js, Angular CLI ni Git, ni iniciar sesión en Docker Hub.

### 1. Descomprimir y levantar toda la plataforma (PowerShell)

```powershell
Expand-Archive -Path "$HOME\Downloads\EventoMax-Portable.zip" -DestinationPath "$HOME\Downloads" -Force
cd "$HOME\Downloads\EventoMax-Portable"
docker compose --env-file .env.demo up -d --wait --no-build
```

> *Nota:* si la carpeta **Descargas** de Windows está redirigida a otra unidad (por ejemplo `F:\...\Downloads`), reemplaza `$HOME\Downloads` por esa ruta o descomprime el `.zip` directamente en `C:\`.
>
> **Tiempo estimado:** ~4 a 5 minutos en un PC en frío (descarga anónima de `17` imágenes públicas + restauración automática); ~95 segundos con imágenes en caché.

### 2. Verificar estado del clúster

```powershell
docker compose --env-file .env.demo ps -a
```

Resultado esperado: **`21/21` servicios persistentes `healthy`** y **`4/4` jobs de inicialización** (`db-restore`, `notify-restore`, `kafka-init`, `rabbitmq-init`) en `Exited (0)`.

---

## Accesos locales (`127.0.0.1`)

| Interfaz | Acceso directo | Autenticación / Modo |
| :--- | :--- | :--- |
| **Portal Web EventoMax** | [Abrir plataforma](http://localhost:8888/index.html) | Microsoft Entra ID (OIDC + PKCE + MFA) |
| **Swagger UI (BFF + Admin)** | [Abrir Swagger](http://localhost:8888/swagger-ui/index.html) · [OpenAPI JSON](http://localhost:8888/v3/api-docs) | Bearer JWT (`ROLE_Admin` + `access_as_user` en APIs Admin) |
| **Apache Kafka UI** | [Abrir Kafka UI](http://localhost:8888/kafka-ui/) | Acceso directo sin login · modo **solo lectura** |
| **RabbitMQ Management** | [Abrir RabbitMQ](http://localhost:8888/rabbitmq/) | Supervisión local: `eventomax` / `eventomax` (`monitoring`, sin consumo ni purga) |
| **Mailpit (contingencia)** | [Abrir Mailpit](http://localhost:8890/) | Bandeja SMTP local (vacía mientras Brevo esté activo) |

---

## Arquitectura local

```mermaid
flowchart LR
    U["Navegador · Angular + MSAL"] <-->|"OIDC + PKCE"| ID["Microsoft Entra ID"]
    U -->|"HTTPS / Bearer JWT"| P["Edge Proxy Nginx (:8888)"]
    subgraph Local["Docker Compose · 21 servicios persistentes + 4 init"]
        P --> F["Frontend Angular SPA (1.0.1)"]
        P -->|"/api · /swagger-ui"| B["BFF Spring Boot · JWT + RBAC"]
        B --> M1["JWT: Productions · Report · Audit"]
        B --> M2["Red interna: Catalog · Notify"]
        B --> A["Admin JWT: Kafka Admin · Rabbit Admin"]
        M1 & M2 --> DB[("PostgreSQL 16 · 5 esquemas")]
        M1 -->|"Eventos (Outbox)"| K["Kafka · 3 brokers + 3 ZK (RF=3)"]
        M1 & M2 -->|"Comandos + DLQ"| R["RabbitMQ · 2 nodos"]
        A --> K & R
        P -->|"/kafka-ui · /rabbitmq"| C["Kafka UI · RabbitMQ Management"]
    end
    M1 -.->|"HTTPS"| G["Microsoft Graph"]
    M2 -.->|"STARTTLS 587"| S["Brevo SMTP"]
```

**Stack:** Angular 22 (`1.0.1`), Java 25 / Spring Boot 4, Microsoft Entra ID + MSAL, Microsoft Graph, PostgreSQL 16 (Flyway), Apache Kafka (`3` ZooKeeper + `3` brokers, `RF=3`, `minISR=2`), RabbitMQ (`2` nodos, `3` colas classic durables con DLQ), Brevo SMTP / Mailpit, Docker Compose y Nginx.

En local, Nginx actúa como Edge Proxy (enruta SPA, `/api/**`, Swagger y consolas en loopback); el BFF y los microservicios protegidos (`Productions`, `Report`, `Audit`, `Kafka Admin` y `Rabbit Admin`) validan firma JWKS, `iss`, `aud`, `exp`, scope `access_as_user` y roles RBAC (`200 / 401 / 403`), mientras `Catalog` y `Notify` operan exclusivamente en la red privada interna.

---

## Guion rápido de demostración

`SOLICITADO → CONFIRMADO → EN_MONTAJE → EN_EJECUCION → CERRADO`

1. **Identidad y seguridad (Portal + Swagger):** iniciar sesión con Microsoft Entra ID y verificar respuestas `200`, `401` (sin token) y `403` (rol insuficiente).
2. **Persistencia (`Producciones` + PostgreSQL):** crear una producción nueva, contratar servicios y reservar equipamiento.
3. **Comandos RabbitMQ y documentación:** confirmar e iniciar montaje (correo real vía Brevo y Ticket de Cuadrilla disponible en el portal; no se adjunta al correo), ejecutar y cerrar la producción para generar y recibir el **Acta de Cierre PDF** (el cierre administrativo genera el Acta y no libera físicamente el equipamiento; la compensación de reservas opera conforme a las reglas de cancelación).
4. **Eventos Kafka, offsets y lag (`Reportes → Kafka Monitor` + Kafka UI + Auditoría):** comprobar clave = ID de producción, partición asignada, `4/4` grupos `STABLE` y consumo independiente de `report-group`, `audit-group` y `audit-timeline-group`.
5. **Administración por API (Swagger):** operar recursos temporales en `Rabbit Admin` (`/api/rabbit-admin`, solo prefijo `demo.*`) y `Kafka Admin` (`/api/kafka-admin`, recursos reales protegidos y reset solo sobre `eft-demo-*` con `dry-run`).

| Rol | Alcance principal |
| :--- | :--- |
| **Admin** | Gestión general, catálogo, reportes + Kafka Monitor, auditoría y APIs `Kafka Admin` / `Rabbit Admin`. |
| **Productor** | Gestión operativa de producciones, catálogo y Ticket de Cuadrilla. |
| **Organizador** | Solicitudes y seguimiento de producciones propias, contacto autorizado y Acta de Cierre. |
| **Auditor** | Consulta del tablero y trazabilidad de eventos de auditoría. |

---

## Vistas del portal

| Dashboard operativo | Gestión de producciones |
| :---: | :---: |
| <img src="public/branding/eventomax/demo/demo-real-1-dashboard.png" alt="Dashboard operativo" width="100%" /> | <img src="public/branding/eventomax/demo/demo-real-2-productions.png" alt="Gestión de producciones" width="100%" /> |
| **Documentación operativa** | **Auditoría de eventos** |
| <img src="public/branding/eventomax/demo/demo-real-3-crewticket.png" alt="Ticket de Cuadrilla" width="100%" /> | <img src="public/branding/eventomax/demo/demo-real-4-audit.png" alt="Auditoría de eventos" width="100%" /> |

---

## Operación y limpieza al finalizar

- **Salud del borde:** comprobar [http://localhost:8888/healthz](http://localhost:8888/healthz) (`ok`).
- **Pausar en PC personal sin perder datos:**

```powershell
cd "$HOME\Downloads\EventoMax-Portable"
docker compose --env-file .env.demo stop
```

- **Limpieza obligatoria en PC institucional / compartido al terminar la defensa:**

```powershell
cd "$HOME\Downloads\EventoMax-Portable"
docker compose --env-file .env.demo down -v
cd "$HOME\Downloads"
Remove-Item -Recurse -Force "$HOME\Downloads\EventoMax-Portable", "$HOME\Downloads\EventoMax-Portable.zip"
```

Cerrar además la sesión de Microsoft Entra ID en el navegador. No publicar ni compartir `.env.demo` ni el `.zip` fuera de canales privados autorizados.

---

## Alternativa: despliegue OCI público sin respaldo privado (`1.0.0`)

Para iniciar un entorno limpio con datos sintéticos sin utilizar `EventoMax-Portable.zip` (requiere únicamente `.env.demo` en `$HOME\Downloads\.env.demo` y Docker Compose con soporte `oci://`):

```powershell
docker compose --env-file "$HOME\Downloads\.env.demo" -p eventomax-eft -f oci://docker.io/nachovn114/eventomax-eft:1.0.0 up -d --wait --no-build
```

Verificación y retiro: sustituir `up -d --wait --no-build` por `ps -a` (`21` servicios + `3` inicializadores) o `down -v`.

---

## Validación técnica (`1.0.1`)

- **Frontend (`eventomax-frontend:1.0.1`, PR #64):** `386/386` pruebas Vitest aprobadas, builds `portable` y `production` exitosos y telemetría real de Consumer Lag sin mocks (`Al día`, `Pendiente de consumo`, `Sin actividad`, `Sin offset comprometido`).
- **Backend (`758` pruebas Maven exitosas):** `ms-eventomax-notify` (`311/311`, incluidas `DlqAuditRabbitIT` y `EmailRetryRabbitIT` con registro `[DLQ_AUDIT_RECORDED]`), `ms-eventomax-bff` (`298/298`), `kafka-admin` (`61/61`) y `rabbit-admin` (`88/88` ejecutadas / `7` opt-in).
- **Verificación integral en vivo (`eventomax-eft-portable`):** `21/21` servicios `healthy`, `4/4` inicializadores `Exited (0)`, `17` imágenes públicas con tag fijo y digest `@sha256` (`0` `:latest`), ciclo completo hasta `CERRADO` con Acta PDF real enviada por Brevo (SHA-256 verificado) y `4/4` Consumer Groups `STABLE` (`report-group`, `audit-group` y `audit-timeline-group` al día con `lag = 0`).

[Docker Hub (`nachovn114`)](https://hub.docker.com/repositories/nachovn114) · [Infraestructura y despliegue](https://github.com/Nachovn12/infra-eventomax) · [Notify](https://github.com/Nachovn12/ms-eventomax-notify)
