<a href="http://localhost:8888/index.html">
  <img src="public/branding/eventomax/logos/eventomax-readme-banner.svg" alt="EventoMax — Portal de Operaciones" width="100%" />
</a>

> **Caso de Estudio 8 · DSY1107 — Desarrollo Cloud Native I · EFT**
>
> **Equipo:** Ignacio Valeria, Benjamín Flores y Benjamín Espinoza.

EventoMax es una plataforma B2B de producción y montaje de eventos. Centraliza las producciones, las reservas de equipamiento, los servicios contratados, la documentación operativa, la reportería y la auditoría.

## Despliegue local — Quick Start

**Docker Desktop + Docker Compose OCI · versión `1.0.0`**

> Distribución publicada y verificada en Docker Hub público (`nachovn114`, versión `1.0.0`, 13 imágenes + artefacto OCI `eventomax-eft:1.0.0` con digests fijados y descarga anónima comprobada).

**Requisitos:**

- Docker Desktop en ejecución, con contenedores Linux AMD64 y una versión de Compose compatible con `oci://` (entorno de referencia: Compose 5.6.0).
- Se recomiendan 16 GB de RAM física y 8 GiB asignados a Docker, espacio disponible para las imágenes y puertos locales 8888 y 8890 libres.
- Internet para descargar las imágenes e iniciar sesión con Microsoft Entra ID; Microsoft Graph y Brevo requieren conectividad cuando están habilitados.
- Archivo `.env.demo` entregado por un canal privado autorizado. Guardarlo en `$HOME\Downloads\.env.demo`.

No se requiere instalar Java, Maven, Node.js, Angular CLI ni Git. La distribución pública prevista no requiere iniciar sesión en Docker Hub.

**1. Iniciar EventoMax desde PowerShell:**

```powershell
docker compose --env-file "$HOME\Downloads\.env.demo" -p eventomax-eft -f oci://docker.io/nachovn114/eventomax-eft:1.0.0 up -d --wait --no-build
```

**2.** Revisar y aprobar el aviso de confianza de Compose fuera de la pantalla compartida. No desactivar sus comprobaciones ni mostrar secretos.

**3.** Abrir el portal e iniciar sesión con la cuenta Microsoft Entra ID autorizada. La inicialización crea datos sintéticos y volúmenes independientes; no restaura datos históricos privados.

## Accesos locales

| Interfaz | Acceso directo | Autenticación |
| :--- | :--- | :--- |
| **Portal Web EventoMax** | [Abrir plataforma](http://localhost:8888/index.html) | Microsoft Entra ID |
| **Swagger UI (BFF)** | [Abrir Swagger](http://localhost:8888/swagger-ui/index.html) · [OpenAPI JSON](http://localhost:8888/v3/api-docs) | JWT para las APIs protegidas |
| **Apache Kafka UI** | [Abrir Kafka UI](http://localhost:8888/kafka-ui/) | Credenciales locales autorizadas |
| **RabbitMQ Management** | [Abrir RabbitMQ](http://localhost:8888/rabbitmq/) | Credenciales locales autorizadas |
| **Mailpit** | [Abrir Mailpit](http://localhost:8890/) | Bandeja local de ensayo SMTP |

## Arquitectura local

```mermaid
flowchart LR
    U["Navegador"] <-->|"OAuth 2.0 + PKCE"| ID["Microsoft Entra ID"]
    U --> P["Edge Proxy Nginx"]
    subgraph Local["Docker Compose · local"]
        P --> F["Angular SPA"]
        P -->|"API + JWT"| B["BFF · RBAC"]
        B --> M["Productions · Catalog · Notify · Report · Audit"]
        B --> A["Kafka Admin · Rabbit Admin"]
        M --> DB[("PostgreSQL")]
        M --> K["Kafka · 3 brokers"]
        M --> R["RabbitMQ · 2 nodos"]
        A --> K & R
        P --> C["Consolas Kafka UI y RabbitMQ"]
    end
    M -.-> G["Microsoft Graph"]
    M -.-> S["Brevo SMTP"]
```

**Stack:** Angular 22, Java 25 / Spring Boot, Microsoft Entra ID + MSAL, PostgreSQL, Apache Kafka (RF=3), RabbitMQ, Docker Compose y Nginx. Mailpit permite ensayar correos sin enviarlos externamente.

El Edge Proxy enruta la SPA, las APIs y las consolas en loopback. El BFF y los microservicios conservan la validación JWT y las reglas de autorización correspondientes. La aplicación se ejecuta localmente; la identidad y las integraciones externas habilitadas requieren Internet.

## Flujo de demostración

`SOLICITADO → CONFIRMADO → EN_MONTAJE → EN_EJECUCION → CERRADO`

1. Crear una producción y gestionar reservas de equipamiento y servicios.
2. Confirmar el evento e iniciar el montaje. Consultar el Ticket de Cuadrilla desde el portal con el rol autorizado; no se adjunta al correo.
3. Avanzar la ejecución y cerrar la producción. El cierre administrativo genera el Acta de Cierre PDF (con entrega al destinatario autorizado cuando el despacho esté habilitado) y no acredita devolución física del equipamiento; la compensación de reservas opera conforme a las reglas existentes de cancelación.
4. Consultar las proyecciones de Report y Audit, el monitor Kafka y las colas RabbitMQ.

| Rol | Alcance principal |
| :--- | :--- |
| **Admin** | Gestión general, catálogo, reportes, auditoría y administración autorizada de brokers. |
| **Productor** | Gestión operativa, catálogo y documentación autorizada. |
| **Organizador** | Solicitudes y seguimiento de producciones propias, contacto y Acta de Cierre. |
| **Auditor** | Consulta del tablero y trazabilidad de eventos. |

Las notificaciones usan el contacto autorizado de la producción, no un correo global. El envío real mediante Brevo está restringido a los destinatarios autorizados. Las operaciones administrativas y los documentos respetan los permisos de cada usuario.

## Vistas del portal

| Dashboard operativo | Gestión de producciones |
| :---: | :---: |
| <img src="public/branding/eventomax/demo/demo-real-1-dashboard.png" alt="Dashboard operativo" width="100%" /> | <img src="public/branding/eventomax/demo/demo-real-2-productions.png" alt="Gestión de producciones" width="100%" /> |
| **Documentación operativa** | **Auditoría de eventos** |
| <img src="public/branding/eventomax/demo/demo-real-3-crewticket.png" alt="Ticket de Cuadrilla" width="100%" /> | <img src="public/branding/eventomax/demo/demo-real-4-audit.png" alt="Auditoría de eventos" width="100%" /> |

*Capturas de referencia del portal; no acreditan por sí solas la distribución OCI publicada.*

## Operación y cierre

Verificar el estado esperado: 21 servicios persistentes saludables y 3 inicializadores con código de salida 0.

```powershell
docker compose --env-file "$HOME\Downloads\.env.demo" -p eventomax-eft -f oci://docker.io/nachovn114/eventomax-eft:1.0.0 ps -a
```

Comprobar [healthz](http://localhost:8888/healthz). Para pausar en un PC personal sin perder datos, usar `stop` en lugar de `ps -a` en el comando anterior.

En un PC compartido, al finalizar y con autorización para eliminar los datos de esa instalación, retirar exclusivamente el proyecto de demo:

```powershell
docker compose --env-file "$HOME\Downloads\.env.demo" -p eventomax-eft -f oci://docker.io/nachovn114/eventomax-eft:1.0.0 down -v
```

`down -v` elimina los volúmenes del proyecto. No ejecutarlo sobre una instalación que deba conservar datos. Retirar el archivo privado descargado y sus copias, y cerrar la sesión de Microsoft en el navegador. No publicar secretos ni compartir `.env.demo` fuera de los canales autorizados.

## Validación y documentación

- **Frontend:** CI histórico con 378 pruebas Vitest aprobadas y build de producción ([evidencia de referencia](https://github.com/Nachovn12/frontend-eventomax/actions/runs/49474951903)).
- **Pruebas backend (`758` pruebas Maven exitosas):** `ms-eventomax-notify` (`311/311`: `204` unitarias + `107` integración, incluidas `DlqAuditRabbitIT` y `EmailRetryRabbitIT` con registro real `[DLQ_AUDIT_RECORDED]` en las 3 DLQ; cuatro suites no ejecutadas), `ms-eventomax-bff` (`298/298`), `kafka-admin` (`61/61`) y `rabbit-admin` (`88/88` ejecutadas / `7` omitidas).
- **Flujo funcional y seguridad:** ciclo completo hasta `CERRADO` con generación y recepción real del Acta PDF en Gmail vía Brevo (SHA-256 coincidente), pruebas en vivo HTTP `401` (`13/13` endpoints sin JWT y con JWT adulterado), reset `eft-demo-*` en Kafka y recursos temporales `demo.*` en RabbitMQ con protección de recursos operacionales.
- **Distribución pública OCI (`1.0.0`):** `14` repositorios públicos en `docker.io/nachovn114` (`24` referencias fijadas por digest `@sha256` descargables anónimamente, `0` secretos ni bind mounts) e instalación independiente validada (`21/21` servicios saludables, `3/3` inicializadores en `0`, `0` OOM; con `.env.demo`: OIDC Entra ID `HTTP 200`, rechazo `401` sin JWT, token Microsoft Graph `HTTP 200` y Brevo STARTTLS `250` sin envío de correos).
- **Pendiente de validar en sesión en vivo:** pruebas RBAC con cuentas reales Entra ID de los distintos roles, ensayos interactivos en Swagger UI con JWT y confirmación de login interactivo en el equipo de destino.

[Docker Hub (`nachovn114`)](https://hub.docker.com/repositories/nachovn114) · [Infraestructura y configuración de despliegue](https://github.com/Nachovn12/infra-eventomax) · [Notify](https://github.com/Nachovn12/ms-eventomax-notify)
