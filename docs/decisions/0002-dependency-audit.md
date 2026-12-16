# ADR 0002: Verified lockfile and release scope

Node 24, npm 11 and exact direct npm dependencies were used. Vite 7 and the React plugin use compatible versions. Tests use Vitest 5; the initial Vitest 3 audit showed vulnerable development packages and was upgraded. Workbox's glob dependency is pinned to glob 15 through npm overrides. The full npm audit after these changes reported zero known advisories for this lockfile. This is not a security certification. The production output runs without Node.js. Tauri and Capacitor native toolchains are independent of npm's advisory database.
