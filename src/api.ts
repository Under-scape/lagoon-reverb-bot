export async function login(url: string, id: string, password: string): Promise<string> {
    const response = await fetch(`${url}/api/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, password }),
    });
    if (!response.ok) { throw new Error(`Login failed (HTTP ${response.status}), check LAGOON_ID and LAGOON_PASSWORD.`); }

    const body = await response.json() as { data?: { jwt?: string } };
    if (!body.data?.jwt) { throw new Error("Login failed: no token in the response, check LAGOON_URL."); }
    return body.data.jwt;
}

export function webSocketUrl(url: string): string {
    return `${url.replace(/^http/, "ws")}/ws`;
}

export function isAdminToken(jwt: string): boolean {
    const payload = Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString();
    return JSON.parse(payload).is_admin === true;
}
