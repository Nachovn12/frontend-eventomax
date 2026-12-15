<a href="https://7dewsdyt7i.execute-api.us-east-1.amazonaws.com/index.html">
  <img src="public/branding/eventomax/logos/eventomax-readme-banner.svg" alt="EventoMax — Portal de Operaciones" width="100%" />
</a>

> **Caso de Estudio 8:** Plataforma B2B de Producción y Montaje de Eventos &nbsp;|&nbsp; **Asignatura:** Desarrollo Cloud Native (`DSY1107`) &nbsp;|&nbsp; **Equipo:** Ignacio Valeria, Benjamín Flores, Benjamín Espinoza

## Contexto del Proyecto

**EventoMax** centraliza la operación diaria de productoras de eventos masivos y empresas de montaje técnico sobre una arquitectura distribuida en **AWS (`us-east-1`)**.

El portal coordina el ciclo completo de cada producción (`SOLICITADO → CONFIRMADO → EN_MONTAJE → EN_EJECUCION → CERRADO`) junto con las reservas de equipamiento y servicios alojadas en **Amazon RDS PostgreSQL**.

Los procesos pesados y documentos operativos (órdenes de cuadrilla **Crew Ticket** y **Actas de Cierre en PDF**) se procesan de forma asíncrona mediante **RabbitMQ**, mientras que los cambios de estado viajan por **Apache Kafka** (`productions.events`) para alimentar el tablero de KPIs y el registro histórico de auditoría. Todo el tráfico hacia los microservicios pasa por `ms-eventomax-bff`, que valida los tokens JWT emitidos por **Microsoft Entra ID** y verifica la propiedad de los recursos antes de entregar archivos o datos sensibles.

## Novedades del Examen Final Transversal (EFT)

- **EFT-07 / Frontend contenerizado:** Dockerfile multi-stage Node 22 → Nginx 1.27, Compose local y productivo, healthcheck HTTP y fallback SPA. La red externa eventomax-net es local a la EC2.
- **Monitor Kafka:** lag y offsets desconocidos se representan como null y «No disponible» / «Sin offset», sin confundirlos con lag real igual a cero. El monitor no ofrece un botón de reset; la operación administrativa se realiza mediante la API autorizada.
- **Identidad y acceso:** se conserva MSAL, Authorization Code + PKCE, guards e interceptor JWT. El portal previsto para EFT usa API Gateway HTTPS y Edge Proxy; S3 queda como respaldo. Validar redirect URI, claims y rutas reales en AWS.

## Accesos previstos (Demo AWS)

El portal objetivo del EFT se sirve mediante **AWS API Gateway HTTPS → Edge Proxy → Angular/Nginx en EC2**. Las APIs requieren JWT; las consolas administrativas requieren autenticación propia y acceso restringido. S3 se conserva como respaldo. Los enlaces corresponden a la configuración prevista y deben verificarse durante el despliegue.

| Interfaz | Enlace HTTPS | Usuario | Contraseña / Método |
| :--- | :--- | :--- | :--- |
| **Portal Web EventoMax** | [Abrir Portal Web](https://7dewsdyt7i.execute-api.us-east-1.amazonaws.com/index.html) | Cuenta Microsoft Entra ID | Login federado OAuth 2.0 (PKCE) |
| **Swagger UI (API BFF)** | [Abrir Swagger UI](https://7dewsdyt7i.execute-api.us-east-1.amazonaws.com/swagger-ui/index.html) · [JSON](https://7dewsdyt7i.execute-api.us-east-1.amazonaws.com/v3/api-docs) | Lectura pública | Para probar `/api/**`: botón **Authorize** con `Bearer <JWT>` |
| **Apache Kafka UI** | [Abrir Kafka UI](https://7dewsdyt7i.execute-api.us-east-1.amazonaws.com/kafka-ui/) | LOGIN_FORM | Acceso autorizado por red privada o túnel |
| **RabbitMQ Management** | [Abrir RabbitMQ UI](https://7dewsdyt7i.execute-api.us-east-1.amazonaws.com/rabbitmq/) | Cuenta autorizada | Credenciales por canal seguro |

*Nota de operación: la infraestructura backend y de mensajería se ejecuta en **AWS Academy Learner Lab**. Antes de iniciar la demostración, verificar que el laboratorio y las instancias `ec2-eventomax-apps`, `ec2-eventomax-kafka` y `ec2-eventomax-mq` estén encendidas (`running`).*

## Roles y Control de Acceso (RBAC)

La autorización se aplica tanto en las rutas del frontend ([`src/app/app.routes.ts`](src/app/app.routes.ts)) como en cada endpoint del BFF a partir del claim `roles` del token de Microsoft Entra ID.

| Rol | Función en la Operación | Vistas Habilitadas | Alcance Principal |
| :--- | :--- | :--- | :--- |
| **`Admin`** | Administración general y gobierno técnico de la plataforma | `/dashboard`, `/productions`, `/catalog`, `/reports`, `/audit` | Gestión global de producciones, CRUD completo de catálogo, reportería ejecutiva, auditoría y administración de colas (`/api/rabbit-admin/**`) |
| **`Productor`** | Dirección técnica y coordinación operativa del montaje | `/dashboard`, `/productions`, `/catalog` | Cambio de estado de producciones, republicación de comandos hacia RabbitMQ, emisión de Crew Tickets, descarga de Actas PDF y consulta de catálogo |
| **`Organizador`** | Contraparte comercial responsable del evento | `/dashboard`, `/productions` | Creación de nuevas solicitudes de producción, actualización de contacto, seguimiento de reservas asociadas y descarga de Actas PDF |
| **`Auditor`** | Revisión de cumplimiento y trazabilidad operativa | `/dashboard`, `/audit` | Lectura del tablero operativo y consulta del historial cronológico de eventos registrados vía Kafka |

Las rutas `/portal` y `/login` son públicas. Si un usuario autenticado intenta acceder a un módulo fuera de su rol, la aplicación redirige a `/forbidden` y el BFF responde `403 Forbidden`.

## Stack e Infraestructura

<table>
  <tr>
    <td align="center" width="20%">
      <img src="public/branding/tech/angular.svg" width="36" height="36" alt="Angular 22" /><br />
      <strong>Angular 22</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/microsoft.svg" width="36" height="36" alt="Microsoft Entra ID" /><br />
      <strong>Entra ID (MSAL)</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/spring-boot.svg" width="36" height="36" alt="Spring Boot" /><br />
      <strong>Spring Boot BFF</strong>
    </td>
    <td align="center" width="20%">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="public/branding/tech/apache-kafka-dark.svg" />
        <img src="public/branding/tech/apache-kafka.svg" width="36" height="36" alt="Apache Kafka" />
      </picture><br />
      <strong>Apache Kafka 3.8</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/rabbitmq.svg" width="36" height="36" alt="RabbitMQ" /><br />
      <strong>RabbitMQ Cluster</strong>
    </td>
  </tr>
  <tr>
    <td align="center" width="20%">
      <img src="public/branding/tech/postgresql.svg" width="36" height="36" alt="PostgreSQL" /><br />
      <strong>PostgreSQL</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/docker.svg" width="36" height="36" alt="Docker" /><br />
      <strong>Docker & Nginx</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/aws.svg" width="36" height="36" alt="AWS API Gateway" /><br />
      <strong>API Gateway</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/aws-ec2.svg" width="36" height="36" alt="Amazon EC2" /><br />
      <strong>Amazon EC2 (×3)</strong>
    </td>
    <td align="center" width="20%">
      <img src="public/branding/tech/aws-s3.svg" width="36" height="36" alt="Amazon S3" /><br />
      <strong>Amazon S3</strong>
    </td>
  </tr>
</table>

## Arquitectura en AWS

```mermaid
flowchart TB
    User["Navegador"]

    S3["Amazon S3<br/>Respaldo de rollback"] -.->|"Solo contingencia"| User
    User -.->|OAuth 2.0 PKCE| Entra["Microsoft Entra ID<br/>Tokens JWT y Roles"]
    User -->|HTTPS · JWT para APIs| APIGW["AWS API Gateway<br/>7dewsdyt7i.us-east-1"]

    subgraph VPC["AWS VPC (us-east-1)"]
        direction TB

        subgraph AppsEC2["ec2-eventomax-apps · 52.20.127.84"]
            direction TB
            Proxy["Nginx Edge Proxy (:8080)"]
            Front["Angular SPA · Nginx (:80)"]
            Proxy -->|"SPA y assets permitidos"| Front
            BFF["ms-eventomax-bff (:8081)<br/>JWT · RBAC · Swagger UI"]
            MS["Servicios de Dominio<br/>productions · catalog · notify · report · audit"]
            ADM["Admin Brokers<br/>kafka-admin · rabbit-admin"]

            Proxy -->|"/api/** · /swagger-ui/**"| BFF
            BFF --> MS
            BFF --> ADM
        end

        APIGW -->|HTTP :8080| Proxy

        KafkaEC2["ec2-eventomax-kafka (172.31.20.204)<br/>3 Brokers Kafka · Kafka UI autenticada"]
        MQEC2["ec2-eventomax-mq (172.31.25.8)<br/>RabbitMQ (2 nodos)"]
        RDS[("Amazon RDS<br/>PostgreSQL")]

        Proxy -->|"Consola autorizada /kafka-ui/"| KafkaEC2
        Proxy -->|"Consola autorizada /rabbitmq/"| MQEC2
        MS -->|Eventos| KafkaEC2
        ADM -->|Tópicos| KafkaEC2
        MS -->|Comandos AMQP| MQEC2
        ADM -->|AmqpAdmin| MQEC2
        MS -->|JDBC| RDS
    end
```

## Ejecución y verificación local

```bash
npm ci
npm test -- --watch=false
npm run build
docker compose -f docker-compose.yml config -q
docker compose -f docker-compose.prod.yml config -q
docker compose -f docker-compose.yml up -d --build
curl --fail http://localhost:4200/index.html
```

El Compose productivo requiere la red externa `eventomax-net` en EC2; seguir el Runbook de Infra. El CI incluye espera activa de Nginx y comparación de `/reports` con `/index.html` para validar el fallback; no prueba el login Entra ID real.

## Vistas del Portal

<table>
  <tr>
    <td width="50%">
      <img src="public/branding/eventomax/demo/demo-real-1-dashboard.png" alt="Dashboard operativo" width="100%" />
      <p align="center"><strong>Dashboard operativo</strong></p>
    </td>
    <td width="50%">
      <img src="public/branding/eventomax/demo/demo-real-2-productions.png" alt="Gestión de producciones" width="100%" />
      <p align="center"><strong>Gestión de producciones</strong></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="public/branding/eventomax/demo/demo-real-3-crewticket.png" alt="Ticket de cuadrilla y Acta PDF" width="100%" />
      <p align="center"><strong>Ticket de cuadrilla y Acta PDF</strong></p>
    </td>
    <td width="50%">
      <img src="public/branding/eventomax/demo/demo-real-4-audit.png" alt="Auditoría de eventos" width="100%" />
      <p align="center"><strong>Auditoría de eventos (Kafka)</strong></p>
    </td>
  </tr>
</table>

## Evidencias de validación EFT

| Evidencia | Resultado |
| :--- | :--- |
| Integración | [#59](https://github.com/Nachovn12/frontend-eventomax/pull/59) y [#60](https://github.com/Nachovn12/frontend-eventomax/pull/60) |
| CI de referencia | [GitHub Actions 49474951903](https://github.com/Nachovn12/frontend-eventomax/actions/runs/49474951903) |
| Commit de código validado | [`3b8065e`](https://github.com/Nachovn12/frontend-eventomax/commit/3b8065e889f0d15726ec52399e493f0ed0040374) |
| Pruebas y build | 378/378 pruebas Vitest, 44/44 archivos, Angular Production Build, validación de ambos Compose, Docker Build y Smoke Test HTTP de Nginx y fallback SPA aprobados. |

**Estado:** código integrado y probado en CI; despliegue definitivo, autenticación real y pruebas integradas en AWS pendientes de verificación. Las capturas y enlaces de la demo son referencias, no evidencia de la versión desplegada.

[Runbook EFT de despliegue y rollback](https://github.com/Nachovn12/infra-eventomax/blob/7f8bb34ae5818439d9b4866bed1c334a799dd365/docs/RUNBOOK_COMPOSE_DESPLIEGUE.md) · [Infraestructura](https://github.com/Nachovn12/infra-eventomax)
