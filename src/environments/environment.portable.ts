/**
 * Portable local Docker environment configuration for EventoMax frontend.
 * Routes API calls to the current browser origin (e.g. http://localhost:8888)
 * served behind the local Nginx Edge Proxy while keeping real Microsoft Entra ID auth.
 * Contains only public SPA configuration — no secrets.
 */
export const environment = {
  production: true,
  tenantId: 'f191bdc8-7926-4722-9ec0-cba663701940',
  frontendClientId: 'b577f07b-edd6-4c6c-8306-93aba3c6feba',
  authority:
    'https://login.microsoftonline.com/f191bdc8-7926-4722-9ec0-cba663701940',
  redirectUri:
    typeof window !== 'undefined' ? window.location.origin + '/index.html' : '/index.html',
  postLogoutRedirectUri:
    typeof window !== 'undefined' ? window.location.origin + '/index.html' : '/index.html',
  apiScope: 'api://a1a87bcd-fed7-4d65-83c3-338389b80093/access_as_user',
  apiGatewayUrl:
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:8888',
  expectedIssuer:
    'https://login.microsoftonline.com/f191bdc8-7926-4722-9ec0-cba663701940/v2.0',
  enableAuditActorAliasRegistration: true,
};
