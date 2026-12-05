const origins = new Set(["http://localhost:8082"]);
export function allowedOrigin(request: Request): boolean {
    return origins.has(request.headers.get("Origin") ?? "");
}
export function responseHeaders(request: Request): Headers {
    const headers = new Headers({
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Vary": "Origin",
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
    });
    if (allowedOrigin(request)) headers.set("Access-Control-Allow-Origin", request.headers.get("Origin")!);
    return headers;
}
