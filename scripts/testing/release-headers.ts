// @ts-nocheck -- Runtime integration fixtures; production modules are checked separately.
export async function headers(){return new Headers((globalThis as any).testAuthorized===false?{}:{'oai-authenticated-user-id':'test-user','oai-authenticated-user-email':'operator@example.invalid'})}
