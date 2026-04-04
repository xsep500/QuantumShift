## About QuantumShift
1. open cmd
2. enter "cd QuantumShift"
3. then enter "npm start"
4. or npm run start:mock

## Injector backend setup (Attach/Execute)
QuantumShift now calls a real backend from the Roblox attach/execute handlers.

Configure one of these environment variables before starting the app:

1. `QUANTUMSHIFT_INJECTOR_ENDPOINT`
- HTTP endpoint that accepts `POST` JSON: `{ "action": "attach" | "execute", "payload": { ... } }`
- Accepted response JSON shapes include:
	- `{ "ok": true|false, "message": "..." }`
	- `{ "success": true|false, "message": "..." }`
	- `{ "status": "ok"|"success"|"error", "message": "..." }`
	- `{ "data": { ...same fields... } }` or `{ "result": { ...same fields... } }`

2. `QUANTUMSHIFT_INJECTOR_COMMAND`
- Full path to your injector executable/script command.
- QuantumShift calls it as:
	- `yourCommand attach`
	- `yourCommand execute "<script>"`
- If command output is JSON (`{ "ok": true|false, "message": "..." }`), QuantumShift reads it.

Optional injector settings:
- `QUANTUMSHIFT_INJECTOR_AUTH_TOKEN` (for endpoint auth)
- `QUANTUMSHIFT_INJECTOR_AUTH_HEADER` (defaults to `Authorization`)
- `QUANTUMSHIFT_INJECTOR_TIMEOUT_MS` (defaults to `15000`)

If neither variable is set, attach/execute will return a configuration error message.

## Quick local test with mock backend
Use this to verify attach and execute end to end.

Fastest option (single command):
- npm run start:mock
- This starts the mock backend and app together and auto-sets QUANTUMSHIFT_INJECTOR_ENDPOINT.

1. In terminal window A, run:
	- npm run injector:mock

2. In terminal window B (PowerShell), set endpoint and start app:
	- $env:QUANTUMSHIFT_INJECTOR_ENDPOINT = "http://127.0.0.1:5791"
	- npm start

3. In QuantumShift:
	- Click Attach and confirm success message.
	- Run Execute with any non-empty script and confirm success message.

4. To test a backend failure path intentionally, execute a script containing:
	- fail-mock