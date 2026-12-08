DN.deepDive({
  'authorization': {
    details: [
      "Authorization decides whether an authenticated (or anonymous) caller may perform an action. ASP.NET Core's model is **policy-based**: a policy is a named set of requirements, and handlers evaluate those requirements against the user's claims and, optionally, the resource being accessed. Roles and claims checks are just built-in requirements.",
      "### Policies over scattered checks",
      "Writing `if (!User.IsInRole(\"admin\"))` throughout the code spreads security rules everywhere and makes them hard to audit or change. Instead, define policies once (`CanRefund`, `CanManageCatalog`) and attach them to endpoints with `RequireAuthorization(\"CanRefund\")` or `[Authorize(Policy = \"CanRefund\")]`. When the rule changes, say refunds now also require MFA, you edit one policy.",
      "### Custom requirements and resources",
      "For rules that go beyond claims, implement `IAuthorizationRequirement` (the data) and `AuthorizationHandler<TRequirement>` (the logic), and register the handler in DI so it can use services. Some decisions depend on the specific object: may this user view **this** order? Resource-based authorization calls `IAuthorizationService.AuthorizeAsync(user, order, requirement)` after loading the resource, and a handler of type `AuthorizationHandler<TRequirement, Order>` makes the decision.",
      "### Secure by default",
      "A **fallback policy** applies to every endpoint that has no authorization metadata of its own. Setting it to 'require an authenticated user' means a newly added endpoint is protected unless someone explicitly marks it `AllowAnonymous`, which turns a forgotten attribute from a security hole into an obvious, reviewable opt-out. Return 401 for unauthenticated callers and 403 for authenticated callers who lack permission; the framework does this for you."
    ],
    examples: [
      c`
builder.Services.AddAuthorizationBuilder()
    .AddPolicy("CanRefund", p => p
        .RequireRole("support", "finance")
        .RequireClaim("amr", "mfa"))                    // must have signed in with MFA
    .AddPolicy("CanManageCatalog", p => p.RequireClaim("permission", "catalog:write"));

app.MapPost("/api/orders/{id:int}/refunds", IssueRefund).RequireAuthorization("CanRefund");
app.MapPut("/api/products/{id:int}", UpdateProduct).RequireAuthorization("CanManageCatalog");

// Controllers: [Authorize(Policy = "CanRefund")]
`,
      c`
public sealed record MinimumAccountAge(TimeSpan Age) : IAuthorizationRequirement;

public sealed class MinimumAccountAgeHandler(TimeProvider time) : AuthorizationHandler<MinimumAccountAge>
{
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context, MinimumAccountAge requirement)
    {
        var createdClaim = context.User.FindFirst("account_created")?.Value;
        if (DateTimeOffset.TryParse(createdClaim, out var created)
            && time.GetUtcNow() - created >= requirement.Age)
        {
            context.Succeed(requirement);
        }
        return Task.CompletedTask;
    }
}

builder.Services.AddSingleton<IAuthorizationHandler, MinimumAccountAgeHandler>();
builder.Services.AddAuthorizationBuilder().AddPolicy("CanSellOnMarketplace",
    p => p.AddRequirements(new MinimumAccountAge(TimeSpan.FromDays(30))));
`,
      c`
public sealed class OrderAccessHandler
    : AuthorizationHandler<OperationAuthorizationRequirement, Order>
{
    protected override Task HandleRequirementAsync(AuthorizationHandlerContext ctx,
        OperationAuthorizationRequirement operation, Order order)
    {
        bool isOwner = order.CustomerId == ctx.User.FindFirstValue("sub");
        if (isOwner || ctx.User.IsInRole("support"))
            ctx.Succeed(operation);
        return Task.CompletedTask;
    }
}

app.MapGet("/api/orders/{id:int}", async (int id, ShopDb db, ClaimsPrincipal user,
    IAuthorizationService auth, CancellationToken ct) =>
{
    var order = await db.Orders.FindAsync([id], ct);
    if (order is null) return Results.NotFound();

    var result = await auth.AuthorizeAsync(user, order, new OperationAuthorizationRequirement { Name = "Read" });
    return result.Succeeded ? Results.Ok(order) : Results.Forbid();
});
`,
      c`
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build());

app.MapGet("/api/orders", ListOrders);                       // protected without saying so
app.MapGet("/api/catalog", ListProducts).AllowAnonymous();   // explicit, reviewable opt-out
app.MapHealthChecks("/health/live").AllowAnonymous();
`
    ]
  },

  'cors': {
    details: [
      "Browsers enforce the **same-origin policy**: JavaScript loaded from one origin (scheme + host + port) cannot read responses from another origin. That protects users: a malicious page cannot call your bank's API with your cookies and read the result. **CORS** (Cross-Origin Resource Sharing) is how a server tells the browser which other origins are allowed to read its responses.",
      "### CORS is about browsers, not security for your API",
      "CORS headers are instructions for browsers. Server-to-server calls, curl and mobile apps ignore them completely, so CORS never replaces authentication and authorization. Its job is narrower: allowing your own trusted front ends, and only them, to call your API from a browser.",
      "### Preflight requests",
      "'Simple' requests (GET or POST with basic headers and form content types) are sent directly, and the browser checks the response headers. Anything else, such as JSON bodies, `PUT` or `DELETE`, or custom headers like `Authorization`, triggers a **preflight**: an `OPTIONS` request asking whether the real request is allowed. The server answers with the allowed origin, methods and headers, optionally with `Access-Control-Max-Age` so browsers can cache the answer.",
      "### Configuring it in ASP.NET Core",
      "Define named policies with explicit origins, methods and headers, and apply them with `UseCors` (after routing, before authentication and authorization) plus per-endpoint `RequireCors` or `[EnableCors]`. Never combine `AllowAnyOrigin` with credentials; the framework refuses it. Often the simplest fix is to avoid cross-origin calls entirely by serving the front end and the API from the same origin, for example through a reverse proxy."
    ],
    examples: [
      c`
builder.Services.AddCors(o => o.AddPolicy("storefront", p => p
    .WithOrigins("https://shop.example", "https://www.shop.example")
    .WithMethods("GET", "POST", "PUT", "DELETE")
    .WithHeaders("Content-Type", "Authorization", "Idempotency-Key")
    .AllowCredentials()                                  // cookies allowed, so origins must be explicit
    .SetPreflightMaxAge(TimeSpan.FromMinutes(10))));

// .AllowAnyOrigin().AllowCredentials() fails at startup:
// The CORS protocol does not allow specifying a wildcard (any) origin and credentials at the same time.
`,
      { name: 'preflight', lang: 'text', src: c`
# The SPA at https://shop.example sends a JSON PUT to https://api.shop.example
OPTIONS /api/cart/items/42 HTTP/1.1
Origin: https://shop.example
Access-Control-Request-Method: PUT
Access-Control-Request-Headers: content-type, idempotency-key

HTTP/1.1 204 No Content
Access-Control-Allow-Origin: https://shop.example
Access-Control-Allow-Methods: GET,POST,PUT,DELETE
Access-Control-Allow-Headers: Content-Type,Authorization,Idempotency-Key
Access-Control-Allow-Credentials: true
Access-Control-Max-Age: 600

# Only after this answer does the browser send the actual PUT
` },
      c`
app.UseRouting();
app.UseCors("storefront");      // after routing (per-endpoint metadata is known),
app.UseAuthentication();        // and before auth: preflight requests carry no credentials
app.UseAuthorization();

app.MapGet("/api/products", ListProducts).RequireCors("storefront");
app.MapPost("/api/webhooks/stripe", HandleStripeWebhook).DisableCors();   // server-to-server only
`,
      { lang: 'text', src: c`
Same origin, no CORS needed:
  https://shop.example/          -> SPA static files
  https://shop.example/api/...   -> reverse proxy (YARP, nginx, Front Door) -> Shop.Api

Different origins, CORS required:
  https://shop.example  ->  https://api.shop.example         (different host)
  http://localhost:5173 ->  https://localhost:7001            (different scheme and port)
` }
    ]
  },

  'rate-limiting': {
    details: [
      "Rate limiting caps how many requests a client can make in a period. It protects your service from abusive or buggy clients, keeps one tenant from starving others, guards expensive endpoints such as login, search and report generation, and controls costs of downstream services. ASP.NET Core includes rate-limiting middleware built on `System.Threading.RateLimiting`.",
      "### The algorithms",
      "A **fixed window** allows N requests per window (say, 5 login attempts per minute), simple but allows bursts at window edges. A **sliding window** divides the window into segments and smooths those edges. A **token bucket** refills tokens at a steady rate up to a maximum, allowing short bursts while enforcing an average rate, which suits public APIs. A **concurrency** limiter caps how many requests run at the same time, regardless of rate, which suits CPU- or memory-heavy endpoints.",
      "### Partitioning",
      "A single global limit lets one heavy client exhaust everyone's capacity. Partitioned limiters keep a separate limiter per key: user id, API key, tenant or client IP (for anonymous traffic). Different partitions can even use different limits, for example a higher token bucket for paying API customers.",
      "### Rejections and deployment",
      "Rejected requests should get `429 Too Many Requests` (the middleware defaults to 503, so set `RejectionStatusCode`) and a `Retry-After` header so well-behaved clients back off. The built-in limiters keep state in memory per instance: with three instances behind a load balancer, the effective limit is roughly three times the configured one. For a true global quota, enforce limits at an API gateway or use a limiter backed by a shared store such as Redis."
    ],
    examples: [
      c`
builder.Services.AddRateLimiter(o =>
{
    o.AddFixedWindowLimiter("login", l =>
    {
        l.PermitLimit = 5; l.Window = TimeSpan.FromMinutes(1);      // 5 attempts per minute
    });
    o.AddSlidingWindowLimiter("search", l =>
    {
        l.PermitLimit = 60; l.Window = TimeSpan.FromMinutes(1); l.SegmentsPerWindow = 6;
    });
    o.AddTokenBucketLimiter("public-api", l =>
    {
        l.TokenLimit = 100; l.TokensPerPeriod = 20;                 // bursts of 100, 20/s on average
        l.ReplenishmentPeriod = TimeSpan.FromSeconds(1);
    });
    o.AddConcurrencyLimiter("pdf-reports", l =>
    {
        l.PermitLimit = 2; l.QueueLimit = 10;                       // at most 2 exports at once
    });
});

app.UseRateLimiter();
app.MapPost("/account/login", Login).RequireRateLimiting("login");
app.MapGet("/reports/{id}/pdf", ExportPdf).RequireRateLimiting("pdf-reports");
`,
      c`
builder.Services.AddRateLimiter(o =>
{
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(ctx =>
    {
        string apiKey = ctx.Request.Headers["X-Api-Key"].ToString();

        if (apiKey.Length == 0)          // anonymous: a small fixed window per IP address
            return RateLimitPartition.GetFixedWindowLimiter(
                ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) });

        return RateLimitPartition.GetTokenBucketLimiter(apiKey,   // customers: a bucket per API key
            _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = 500, TokensPerPeriod = 100, ReplenishmentPeriod = TimeSpan.FromSeconds(1)
            });
    });
});
`,
      c`
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;   // the default is 503
    o.OnRejected = (context, ct) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out TimeSpan retryAfter))
            context.HttpContext.Response.Headers.RetryAfter =
                ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString();
        return ValueTask.CompletedTask;
    };
    o.AddFixedWindowLimiter("login", l => { l.PermitLimit = 5; l.Window = TimeSpan.FromMinutes(1); });
});
`,
      { lang: 'text', src: c`
Three API instances behind a load balancer, each configured with 100 requests/minute:

  client -> load balancer -> instance A   counts up to 100
                          -> instance B   counts up to 100
                          -> instance C   counts up to 100

  Effective limit: about 300/minute, and it changes every time you scale.

For a true global quota, count in one place:
  - at the gateway (Azure API Management, Kong, Envoy, NGINX), or
  - in a shared store (a Redis-backed rate limiter)
` }
    ]
  },

  'web-caching': {
    details: [
      "Caching stores the result of expensive work so later requests can reuse it. In a web app it can happen at several layers: the client and CDNs (driven by HTTP cache headers), the server's response pipeline (output caching), and inside your code around expensive queries or remote calls (memory, distributed or hybrid caches).",
      "### Output caching",
      "Output caching (.NET 7+) stores whole HTTP responses on the server and serves them without running the endpoint. Policies define expiry, which query parameters, headers or custom values vary the cache key, and **tags** that group entries. When data changes, `EvictByTagAsync(\"products\")` removes every cached response that depended on it. By default it caches only successful GET and HEAD requests from anonymous users, and it can use Redis as a shared store across instances.",
      "### HybridCache",
      "For data inside your code, `HybridCache` (.NET 9) combines a fast in-process L1 cache with an optional distributed L2 cache such as Redis, and its `GetOrCreateAsync` guarantees that only one caller per key runs the factory while others wait for the result. That **stampede protection** matters when a popular key expires under load. It also supports tags for invalidation and serializes values for L2 automatically.",
      "### Getting cache keys right",
      "The most dangerous caching bug is a key that is missing something that changes the result: serving one tenant's prices to another, one user's cart to another, or English text to German users. Include tenant, user (or avoid caching personal data), culture, currency and every relevant query parameter. Prefer short expirations plus explicit invalidation, and measure hit rates to confirm the cache is actually helping."
    ],
    examples: [
      c`
builder.Services.AddOutputCache(o =>
    o.AddPolicy("catalog", p => p.Expire(TimeSpan.FromMinutes(10)).Tag("products")));

app.UseOutputCache();

app.MapGet("/api/products", ListProducts).CacheOutput("catalog");
app.MapGet("/api/products/{id:int}", GetProduct).CacheOutput("catalog");

app.MapPut("/api/products/{id:int}", async (int id, ProductUpdate update, CatalogService catalog,
    IOutputCacheStore cache, CancellationToken ct) =>
{
    await catalog.UpdateAsync(id, update, ct);
    await cache.EvictByTagAsync("products", ct);     // the next GETs rebuild the cached responses
    return TypedResults.NoContent();
});
`,
      c`
builder.Services.AddStackExchangeRedisCache(o =>
    o.Configuration = builder.Configuration.GetConnectionString("Redis"));
builder.Services.AddHybridCache(o => o.DefaultEntryOptions = new HybridCacheEntryOptions
{
    Expiration = TimeSpan.FromMinutes(30),           // L2: Redis, shared by all instances
    LocalCacheExpiration = TimeSpan.FromMinutes(2)   // L1: in-process memory
});

public sealed class ProductReader(HybridCache cache, ShopDb db)
{
    public ValueTask<ProductDto?> GetAsync(int id, CancellationToken ct) =>
        cache.GetOrCreateAsync(
            $"product:{id}",
            async token => await db.Products
                .Where(p => p.Id == id)
                .Select(p => new ProductDto(p.Id, p.Name, p.Price))
                .FirstOrDefaultAsync(token),
            tags: ["products"],
            cancellationToken: ct);
    // 500 concurrent requests for a cold key cause exactly one database query.
}
`,
      c`
// Response caching follows HTTP rules: the response's Cache-Control decides,
// and browsers and CDNs can cache it too
builder.Services.AddResponseCaching();
app.UseResponseCaching();

app.MapGet("/api/countries", (HttpContext ctx) =>
{
    ctx.Response.GetTypedHeaders().CacheControl = new() { Public = true, MaxAge = TimeSpan.FromHours(1) };
    return Countries.All;
});
// A client that sends "Cache-Control: no-cache" bypasses this server cache,
// which is why output caching (the server decides, supports tags) is usually preferred.
`,
      c`
builder.Services.AddOutputCache(o =>
    o.AddPolicy("tenant-catalog", p => p
        .Expire(TimeSpan.FromMinutes(5))
        .SetVaryByQuery("page", "category", "sort")              // ?page=2 vs ?page=3
        .SetVaryByHeader("Accept-Language")                       // localised names and prices
        .VaryByValue(ctx => new("tenant", ctx.Request.Host.Host)) // acme.shop.example vs globex...
        .Tag("products")));

// Leave one of these out and tenant A's prices are served to tenant B,
// or English product names to German customers.
`
    ]
  },

  'health-checks': {
    details: [
      "Health checks let orchestrators and load balancers ask an instance whether it is working. ASP.NET Core's health checks framework runs registered checks when an endpoint such as `/health/ready` is called and returns Healthy, Degraded or Unhealthy with an appropriate status code. Kubernetes probes, Azure App Service, AWS load balancers and uptime monitors all consume these endpoints.",
      "### Liveness versus readiness",
      "A **liveness** check answers 'is this process fundamentally broken?' If it fails, the orchestrator restarts the container. It should be cheap and should not depend on external systems: if the database is down, restarting every API pod makes things worse, not better. A **readiness** check answers 'can this instance serve traffic right now?' It may verify that the database and cache are reachable and that warm-up has finished; if it fails, the instance is removed from the load balancer but not restarted. Kubernetes also has startup probes for slow-starting apps.",
      "### Writing and composing checks",
      "Checks implement `IHealthCheck` or are added from packages: EF Core (`AddDbContextCheck`) and the community AspNetCore.HealthChecks.* libraries cover SQL Server, PostgreSQL, Redis, RabbitMQ, Kafka, Azure services, URLs and more. Tags group checks so each endpoint runs only the relevant subset. Use Degraded for non-critical dependencies so the instance keeps serving traffic while alerts fire.",
      "### Keep details private",
      "A detailed health response lists your dependencies, their names and error messages, which is useful reconnaissance for an attacker. Public endpoints should return only the status. Expose detailed JSON on an internal port, behind authorization, or only to your monitoring system, and keep checks fast with timeouts so a slow dependency does not make the health endpoint itself hang."
    ],
    examples: [
      c`
builder.Services.AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"]);

app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live")    // no database or network calls
});
// Kubernetes livenessProbe -> /health/live
// If PostgreSQL is down, restarting the API pods would not help,
// so dependencies must not be part of liveness.
`,
      c`
builder.Services.AddHealthChecks()
    .AddDbContextCheck<ShopDb>("database", tags: ["ready"])
    .AddCheck<CatalogWarmupCheck>("catalog-warmup", tags: ["ready"]);

app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("ready")
});

public sealed class CatalogWarmupCheck(CatalogCache catalog) : IHealthCheck
{
    public Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken ct = default) =>
        Task.FromResult(catalog.IsWarm
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Unhealthy("Product catalog is still loading"));
}
`,
      c`
// Packages: AspNetCore.HealthChecks.NpgSql, .Redis, .Uris
builder.Services.AddHealthChecks()
    .AddNpgSql(builder.Configuration.GetConnectionString("Shop")!, name: "postgres", tags: ["ready"])
    .AddRedis(builder.Configuration.GetConnectionString("Redis")!, name: "redis", tags: ["ready"])
    .AddUrlGroup(new Uri("https://status.carrier.example/ping"), name: "carrier-api",
        failureStatus: HealthStatus.Degraded,            // shipping quotes degrade, checkout still works
        tags: ["ready"]);
`,
      c`
// Public: only "Healthy" / "Unhealthy" and the status code
app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = c => c.Tags.Contains("ready")
});

// Detailed JSON (check names, durations, errors) for operators only:
// on an internal port that the public ingress does not route, and behind a policy
app.MapHealthChecks("/internal/health", new HealthCheckOptions
{
    ResponseWriter = UIResponseWriter.WriteHealthCheckUIResponse   // AspNetCore.HealthChecks.UI.Client
})
.RequireHost("*:8081")
.RequireAuthorization("Ops");
`
    ]
  },

  'background-services': {
    details: [
      "A **hosted service** is a component the host starts when the application starts and stops when it shuts down. `BackgroundService` is a convenient base class: you override `ExecuteAsync(CancellationToken stoppingToken)`, typically with a loop, and the host runs it alongside your web endpoints. Typical uses are queue consumers, periodic synchronisation, outbox publishers, cache warmers and cleanup jobs.",
      "### Lifetimes and scopes",
      "Hosted services are registered as singletons and live for the whole application. They therefore cannot take scoped services such as `DbContext` in their constructor. Inject `IServiceScopeFactory` instead and create a scope per unit of work (per message, per batch, per timer tick), resolve the scoped services from it, and dispose the scope afterwards so each unit of work gets fresh state and connections are returned.",
      "### Failure behaviour",
      "Since .NET 6, an unhandled exception that escapes `ExecuteAsync` stops the entire host by default (`BackgroundServiceExceptionBehavior.StopHost`), which takes your web API down with it. Catch exceptions inside the loop, log them, and continue with the next iteration, possibly after a delay. Let `OperationCanceledException` propagate when the stopping token is cancelled.",
      "### Shutdown and when to use something bigger",
      "On SIGTERM the host cancels `stoppingToken` and waits up to `HostOptions.ShutdownTimeout` (30 seconds by default) for services to finish. Honour the token, finish or checkpoint in-flight work, and make sure the container orchestrator's grace period is longer than that timeout. In-process background services lose queued work on a crash and run on every instance; for durable, retryable, scheduled or exactly-once-per-cluster jobs, use Hangfire, Quartz.NET, or a message broker."
    ],
    examples: [
      c`
public sealed class ExchangeRateRefresher(IExchangeRateClient client, ExchangeRateCache cache)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            cache.Replace(await client.GetLatestAsync(stoppingToken));
            await Task.Delay(TimeSpan.FromMinutes(10), stoppingToken);
        }
    }
}

builder.Services.AddSingleton<ExchangeRateCache>();
builder.Services.AddHostedService<ExchangeRateRefresher>();
`,
      c`
public sealed class AbandonedCartReminder(IServiceScopeFactory scopes, TimeProvider time) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(15), time);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await using var scope = scopes.CreateAsyncScope();          // one scope per batch
            var db = scope.ServiceProvider.GetRequiredService<ShopDb>();
            var mailer = scope.ServiceProvider.GetRequiredService<IMailer>();

            var cutoff = time.GetUtcNow().AddHours(-2);
            var carts = await db.Carts.Where(c => c.UpdatedAt < cutoff && !c.Reminded)
                                      .ToListAsync(stoppingToken);
            foreach (var cart in carts)
            {
                await mailer.SendAsync(cart.Email, "You left something in your cart", stoppingToken);
                cart.Reminded = true;
            }
            await db.SaveChangesAsync(stoppingToken);
        }                                                               // DbContext disposed here
    }
}
`,
      c`
public sealed class OutboxPublisher(IOutbox outbox, ILogger<OutboxPublisher> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await outbox.PublishBatchAsync(stoppingToken);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Outbox batch failed; retrying in 10 seconds");
            }
            await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
        }
    }
}
// Without the try/catch, the first failure ends ExecuteAsync and, by default, stops the
// whole host (BackgroundServiceExceptionBehavior.StopHost), taking the API down too.
`,
      c`
builder.Services.Configure<HostOptions>(o => o.ShutdownTimeout = TimeSpan.FromSeconds(45));

public sealed class ImportWorker(Channel<ImportFile> files, Importer importer) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Stops taking NEW files as soon as shutdown begins...
        await foreach (var file in files.Reader.ReadAllAsync(stoppingToken))
        {
            // ...but gives the file in progress up to 40 s to finish cleanly
            using var perFile = new CancellationTokenSource(TimeSpan.FromSeconds(40));
            await importer.ImportAsync(file, perFile.Token);
        }
    }
}
// Kubernetes: terminationGracePeriodSeconds must be larger than ShutdownTimeout.
`,
      c`
// Hangfire: jobs stored in the database, retried automatically, run once across all instances
builder.Services.AddHangfire(c => c.UsePostgreSqlStorage(o =>
    o.UseNpgsqlConnection(builder.Configuration.GetConnectionString("Shop"))));
builder.Services.AddHangfireServer();

app.MapPost("/orders/{id:int}/invoice", (int id, IBackgroundJobClient jobs) =>
{
    jobs.Enqueue<InvoiceService>(s => s.GenerateAndEmailAsync(id, CancellationToken.None));
    return Results.Accepted();                 // survives restarts and deployments
});

RecurringJob.AddOrUpdate<ReportService>("daily-sales",
    s => s.SendDailySalesAsync(CancellationToken.None), Cron.Daily(2));   // 02:00 every day
`
    ]
  },

  'httpclient-factory': {
    details: [
      "`HttpClient` is the API for calling HTTP services, but using it correctly at scale has two traps. Creating and disposing a client per request leaves sockets in `TIME_WAIT` and can exhaust ports under load. Keeping one static client forever avoids that but holds connections indefinitely, so DNS changes (blue-green deployments, failovers) are never noticed. `IHttpClientFactory` solves both by pooling and periodically recycling the underlying handlers.",
      "### Named and typed clients",
      "Register clients with `AddHttpClient`. A **named client** is configured once (base address, headers, timeout) and created by name. A **typed client** is a class that receives a configured `HttpClient` in its constructor and exposes domain methods such as `TrackAsync(trackingNumber)`, which keeps URLs and JSON details out of business code and is easy to fake in tests. Typed clients are transient; do not capture them in singletons.",
      "### Message handlers",
      "Each client has a pipeline of `DelegatingHandler`s, the outgoing-request equivalent of middleware. Handlers add authentication headers, correlation ids, logging, caching or test doubles without touching the client class. `Microsoft.Extensions.Http.Resilience` adds a standard resilience pipeline (rate limiter, total timeout, retry with exponential backoff and jitter, circuit breaker, per-attempt timeout) with one call to `AddStandardResilienceHandler()`, built on Polly v8.",
      "### JSON helpers",
      "`System.Net.Http.Json` adds `GetFromJsonAsync`, `PostAsJsonAsync`, `PutAsJsonAsync`, `ReadFromJsonAsync` and `GetFromJsonAsAsyncEnumerable`, which handle serialization with System.Text.Json web defaults, content types and streaming. Always pass a `CancellationToken`, check status codes deliberately (`EnsureSuccessStatusCode` or explicit handling), and set realistic timeouts."
    ],
    examples: [
      c`
// Socket exhaustion: every disposed client leaves its connection in TIME_WAIT for minutes
app.MapGet("/rates", async () =>
{
    using var http = new HttpClient();                       // a new connection pool per request
    return await http.GetStringAsync("https://fx.example.com/latest");
});

// Stale DNS: a static HttpClient keeps its connections (and old IP addresses) forever
//   private static readonly HttpClient Shared = new();

// The factory pools handlers and recycles them (every 2 minutes by default)
builder.Services.AddHttpClient("fx", c => c.BaseAddress = new Uri("https://fx.example.com/"));
`,
      c`
public sealed class CarrierClient(HttpClient http)
{
    public Task<TrackingInfo?> TrackAsync(string trackingNumber, CancellationToken ct) =>
        http.GetFromJsonAsync<TrackingInfo>(
            $"v2/shipments/{Uri.EscapeDataString(trackingNumber)}", ct);

    public async Task<Label> CreateLabelAsync(LabelRequest request, CancellationToken ct)
    {
        using var response = await http.PostAsJsonAsync("v2/labels", request, ct);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<Label>(ct))!;
    }
}

builder.Services.AddHttpClient<CarrierClient>(c =>
{
    c.BaseAddress = new Uri("https://api.carrier.example/");
    c.Timeout = TimeSpan.FromSeconds(30);
});
`,
      c`
builder.Services.AddHttpClient<CarrierClient>(c => c.BaseAddress = new Uri("https://api.carrier.example/"))
    .AddStandardResilienceHandler(o =>
    {
        o.Retry.MaxRetryAttempts = 3;                               // exponential backoff + jitter
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(5);         // per attempt
        o.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(20);   // across all attempts
        o.CircuitBreaker.BreakDuration = TimeSpan.FromSeconds(30);  // stop hammering a failing API
    });
`,
      c`
public sealed class CarrierAuthHandler(ICarrierTokenProvider tokens) : DelegatingHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken ct)
    {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await tokens.GetAsync(ct));
        request.Headers.TryAddWithoutValidation("X-Correlation-Id", Activity.Current?.TraceId.ToString());
        return await base.SendAsync(request, ct);
    }
}

builder.Services.AddTransient<CarrierAuthHandler>();
builder.Services.AddHttpClient<CarrierClient>(c => c.BaseAddress = new Uri("https://api.carrier.example/"))
    .AddHttpMessageHandler<CarrierAuthHandler>();
`,
      c`
var product = await http.GetFromJsonAsync<Product>("catalog/products/BEANS-1KG", ct);

using var created = await http.PostAsJsonAsync("orders",
    new CreateOrder("cus_381", [new OrderLineRequest("BEANS-1KG", 2)]), ct);
created.EnsureSuccessStatusCode();
var order = await created.Content.ReadFromJsonAsync<OrderDto>(ct);

// Stream a large JSON array instead of buffering the whole response
await foreach (var p in http.GetFromJsonAsAsyncEnumerable<Product>("catalog/products?all=true", ct))
    await searchIndex.UpsertAsync(p!, ct);
`
    ]
  },

  'openapi': {
    details: [
      "OpenAPI (formerly Swagger) is a standard, machine-readable description of an HTTP API: its paths, operations, parameters, request and response schemas, status codes and security schemes. Tools use the document to render interactive documentation, generate client SDKs, run contract tests, configure API gateways and detect breaking changes.",
      "### Built-in support",
      "Since .NET 9, ASP.NET Core generates OpenAPI documents itself through `Microsoft.AspNetCore.OpenApi`: `AddOpenApi()` registers the generator and `MapOpenApi()` serves the document, by default at `/openapi/v1.json`. Swashbuckle is no longer in the project templates. The built-in generator understands Minimal APIs and controllers, typed results, validation attributes and metadata, and supports build-time generation. A UI is a separate choice, for example Scalar or Swagger UI pointed at the document.",
      "### OpenAPI 3.1 in .NET 10",
      ".NET 10 emits OpenAPI 3.1 by default, which aligns schemas with JSON Schema 2020-12 (for example, nullable types are expressed as type unions), and can serve the document as YAML. If older tooling only understands 3.0, you can choose the version per document.",
      "### A useful document",
      "A good API description is written deliberately: summaries and descriptions on operations, explicit response types for every status code, problem details for errors, examples, and a security scheme. Typed results describe responses automatically; `.WithSummary()`, `.WithDescription()`, `.Produces<T>()` and XML documentation comments fill in the rest. Transformers modify the document, operations or schemas programmatically, which is how you add servers, contact information or security requirements in one place."
    ],
    examples: [
      c`
builder.Services.AddOpenApi();              // Microsoft.AspNetCore.OpenApi

var app = builder.Build();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();                       // GET /openapi/v1.json
    // The UI is a separate choice, for example Scalar: app.MapScalarApiReference();
}
`,
      c`
// .NET 10 produces OpenAPI 3.1 by default
builder.Services.AddOpenApi(o =>
{
    // Opt back into 3.0 if a tool in your pipeline cannot read 3.1 yet
    o.OpenApiVersion = Microsoft.OpenApi.OpenApiSpecVersion.OpenApi3_0;
});

// .NET 10 can also serve YAML
app.MapOpenApi("/openapi/{documentName}.yaml");
`,
      c`
app.MapPost("/api/orders/{id:int}/refunds", IssueRefund)
   .WithName("IssueRefund")
   .WithSummary("Refund all or part of an order")
   .WithDescription("The refund goes back to the original payment method. " +
                    "Partial refunds can be issued several times, up to the order total.")
   .Produces<RefundDto>(StatusCodes.Status201Created)
   .ProducesProblem(StatusCodes.Status409Conflict)
   .ProducesValidationProblem();

// With <GenerateDocumentationFile>true</GenerateDocumentationFile>,
// .NET 10 also includes /// XML comments from handlers and types.
`,
      c`
builder.Services.AddOpenApi(o =>
{
    o.AddDocumentTransformer((document, context, ct) =>
    {
        document.Info.Title = "Contoso Shop API";
        document.Info.Description = "Orders, catalog and payments for the Contoso storefront.";
        document.Info.Contact = new() { Name = "Platform team", Email = "api@contoso.example" };
        document.Servers = [new() { Url = "https://api.shop.example" }];
        return Task.CompletedTask;
    });
});
`,
      { lang: 'xml', src: c`
<!-- Shop.Api.csproj: write the OpenAPI document to openapi/ on every build -->
<ItemGroup>
  <PackageReference Include="Microsoft.Extensions.ApiDescription.Server" Version="10.0.0"
                    PrivateAssets="all" />
</ItemGroup>
<PropertyGroup>
  <OpenApiDocumentsDirectory>$(MSBuildProjectDirectory)/openapi</OpenApiDocumentsDirectory>
</PropertyGroup>

<!-- Then generate a typed client for the storefront, for example with Kiota:
     kiota generate -l CSharp -d openapi/Shop.Api.json -c ShopApiClient -n Shop.Client -o ./Client -->
` }
    ]
  },

  'api-versioning': {
    details: [
      "Public and partner APIs have clients you do not control and cannot update in lockstep with your releases. API versioning lets you introduce breaking changes in a new version while existing clients keep working against the old one, and gives everyone a clear, documented path to migrate.",
      "### Avoid versions when you can",
      "Most changes do not need a new version. Adding endpoints, adding optional request fields and adding response fields are backward compatible, as long as clients ignore unknown fields (a rule worth stating in your API guidelines). Breaking changes include removing or renaming fields, changing a field's type, units or meaning, making an optional field required, and changing status codes or error formats.",
      "### Choosing a scheme",
      "**URL segments** (`/v2/orders`) are explicit, easy to test in a browser, cache-friendly and visible in logs, which is why they are the most common choice. **Query strings** (`?api-version=2.0`) and **headers** (`api-version: 2.0`) keep resource URLs stable but are easier to forget. The `Asp.Versioning` packages support all of these for Minimal APIs and controllers, integrate with OpenAPI to produce one document per version, and can report supported and deprecated versions in response headers.",
      "### Deprecation is a process",
      "Supporting old versions forever multiplies maintenance and testing cost. Mark a version deprecated, report it in headers and documentation, announce a sunset date, measure which clients still call it, contact them, and only then remove it. Telemetry on version usage turns removal from a guess into a decision."
    ],
    examples: [
      c`
// v1 response today
public sealed record OrderDto(int Id, decimal Total, string Status);

// Backward compatible: new optional fields. Clients that ignore unknown fields keep working.
public sealed record OrderDtoNext(int Id, decimal Total, string Status,
    string? TrackingUrl = null, DateTimeOffset? EstimatedDelivery = null);

// Breaking changes that DO need a new version:
//  - renaming or removing a field (Total -> Amount)
//  - changing type or meaning (Total in cents instead of euros)
//  - making an optional request field required
`,
      c`
// Package Asp.Versioning.Http
builder.Services.AddApiVersioning(o =>
{
    o.DefaultApiVersion = new ApiVersion(1);
    o.ReportApiVersions = true;
    o.ApiVersionReader = new UrlSegmentApiVersionReader();   // or new HeaderApiVersionReader("api-version")
});

var versions = app.NewApiVersionSet()
    .HasApiVersion(new ApiVersion(1))
    .HasApiVersion(new ApiVersion(2))
    .Build();

var orders = app.MapGroup("/api/v{version:apiVersion}/orders").WithApiVersionSet(versions);
orders.MapGet("/{id:int}", GetOrderV1).MapToApiVersion(1);    // /api/v1/orders/42
orders.MapGet("/{id:int}", GetOrderV2).MapToApiVersion(2);    // /api/v2/orders/42
`,
      c`
var versions = app.NewApiVersionSet()
    .HasDeprecatedApiVersion(new ApiVersion(1))
    .HasApiVersion(new ApiVersion(2))
    .ReportApiVersions()
    .Build();

// Every response from these endpoints now carries:
//   api-supported-versions: 2.0
//   api-deprecated-versions: 1.0
// and the generated OpenAPI document marks the v1 operations as deprecated.
`,
      c`
// Announce the end date in responses (Sunset header) with a migration link
builder.Services.AddApiVersioning(o =>
    o.Policies.Sunset(1)
        .Effective(new DateTimeOffset(2027, 6, 30, 0, 0, 0, TimeSpan.Zero))
        .Link("https://developer.shop.example/migrate-to-v2"));

// Measure who still calls v1 before removing it
app.Use(async (ctx, next) =>
{
    await next(ctx);
    if (ctx.GetRequestedApiVersion() is { MajorVersion: 1 })
        apiMetrics.V1Requests.Add(1,
            new KeyValuePair<string, object?>("client_id", ctx.User.FindFirst("client_id")?.Value));
});
`
    ]
  },

  'signalr': {
    details: [
      "SignalR adds real-time, two-way communication to ASP.NET Core apps. The server can push messages to connected clients the moment something happens (an order status changes, a price updates, a chat message arrives) instead of clients polling. It negotiates the best transport available, WebSockets, then Server-Sent Events, then long polling, and handles reconnection and message framing for you.",
      "### Hubs",
      "A **hub** is a class whose public methods clients can invoke, and which can call methods on clients. `Clients.All`, `Clients.Caller`, `Clients.Group(name)` and `Clients.User(userId)` address recipients. Groups are lightweight, named sets of connections (for example, everyone following order 1042) that you add connections to and remove them from. Clients exist for JavaScript/TypeScript, .NET, Java and Swift.",
      "### Strong typing and pushing from anywhere",
      "Calling clients by method-name strings is error-prone. A strongly typed hub, `Hub<ITrackingClient>`, declares the client methods in an interface, so `Clients.Group(g).StatusChanged(id, status)` is checked by the compiler. Code outside a hub, such as a background service consuming carrier events or a controller handling a webhook, sends messages through `IHubContext<THub>` (or `IHubContext<THub, TClient>`).",
      "### Scaling out",
      "A connection lives on one server. With several instances, a message sent on instance A must reach clients connected to instance B. A **backplane** (Redis pub/sub) forwards messages between instances; Azure SignalR Service goes further and holds all client connections itself, so your app servers only handle hub logic. Without WebSockets-only transport, load balancers also need sticky sessions so the negotiation and connection requests reach the same instance."
    ],
    examples: [
      c`
builder.Services.AddSignalR();
app.MapHub<OrderTrackingHub>("/hubs/tracking");

public sealed class OrderTrackingHub : Hub
{
    // Called by the browser: follow one order's updates
    public Task Follow(int orderId) =>
        Groups.AddToGroupAsync(Context.ConnectionId, $"order-{orderId}");

    // Called by the courier app: push a status to everyone following that order
    public Task UpdateStatus(int orderId, string status) =>
        Clients.Group($"order-{orderId}").SendAsync("statusChanged", orderId, status);
}

// JavaScript client:
//   connection.on("statusChanged", (id, status) => render(id, status));
//   await connection.invoke("Follow", 1042);
`,
      c`
public interface ITrackingClient
{
    Task StatusChanged(int orderId, string status);
    Task CourierLocation(int orderId, double lat, double lng);
}

public sealed class OrderTrackingHub : Hub<ITrackingClient>
{
    public async Task Follow(int orderId)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, $"order-{orderId}");
        await Clients.Caller.StatusChanged(orderId, "Following");   // compile-checked, no strings
    }
}
`,
      c`
// A background service turns carrier webhooks into live updates for customers
public sealed class ShipmentEventsRelay(
    ChannelReader<ShipmentEvent> carrierEvents,
    IHubContext<OrderTrackingHub, ITrackingClient> hub) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var evt in carrierEvents.ReadAllAsync(stoppingToken))
            await hub.Clients.Group($"order-{evt.OrderId}").StatusChanged(evt.OrderId, evt.Status);
    }
}
`,
      c`
// Several API instances: a message sent on instance A must reach clients connected to B
builder.Services.AddSignalR()
    .AddStackExchangeRedis(builder.Configuration.GetConnectionString("Redis")!,
        o => o.Configuration.ChannelPrefix = RedisChannel.Literal("shop-signalr"));

// Or let Azure SignalR Service hold all client connections:
// builder.Services.AddSignalR().AddAzureSignalR(builder.Configuration["Azure:SignalR:ConnectionString"]);
`
    ]
  },

  'grpc': {
    details: [
      "gRPC is a contract-first RPC framework that uses **Protocol Buffers** for compact binary messages and HTTP/2 for transport. You describe services and messages in a `.proto` file, and tooling generates strongly typed server base classes and clients for many languages. It is well suited to internal service-to-service communication where performance, strict contracts and streaming matter.",
      "### Contracts and code generation",
      "The `Grpc.Tools` package compiles `.proto` files during the build. On the server you derive from the generated `ServiceBase` and override methods; on the client you call methods on the generated client class. Because both sides share the contract, field types and names cannot drift, and protobuf's field numbering lets you evolve messages compatibly: add fields with new numbers, never reuse or renumber old ones.",
      "### Four call types",
      "**Unary** calls send one request and get one response. **Server streaming** sends one request and receives a stream (live stock levels, progress updates). **Client streaming** sends a stream and gets one response (uploading telemetry). **Bidirectional streaming** sends and receives independently (chat, collaborative editing). Streams map naturally to `IAsyncEnumerable` and `IServerStreamWriter<T>` in .NET.",
      "### Production concerns",
      "Always set a **deadline** on calls; the deadline travels with the request so servers can stop work the caller no longer waits for, and call-context propagation forwards it to downstream gRPC calls. Browsers cannot speak raw gRPC, so public APIs use gRPC-Web or JSON transcoding, which exposes the same service as REST-style JSON endpoints from annotations in the proto file. Register clients with `AddGrpcClient` to get `IHttpClientFactory` integration, resilience handlers and configuration."
    ],
    examples: [
      { name: 'inventory.proto', lang: 'text', src: c`
syntax = "proto3";
option csharp_namespace = "Shop.Inventory.Grpc";

service Inventory {
  rpc GetStock (StockRequest) returns (StockReply);
  rpc WatchStock (StockRequest) returns (stream StockReply);
}

message StockRequest {
  string sku = 1;
  string warehouse = 2;
}

message StockReply {
  string sku = 1;
  int32 on_hand = 2;
  int32 reserved = 3;
}

// Shop.Inventory.csproj: <Protobuf Include="Protos/inventory.proto" GrpcServices="Server" />
// The client project uses GrpcServices="Client" with the same file.
` },
      c`
public sealed class InventoryService(IStockStore stock) : Inventory.InventoryBase
{
    // Unary: one request, one response
    public override async Task<StockReply> GetStock(StockRequest request, ServerCallContext context)
    {
        var level = await stock.GetAsync(request.Sku, request.Warehouse, context.CancellationToken);
        return new StockReply { Sku = request.Sku, OnHand = level.OnHand, Reserved = level.Reserved };
    }

    // Server streaming: push every change until the client disconnects or the deadline passes
    public override async Task WatchStock(StockRequest request,
        IServerStreamWriter<StockReply> responses, ServerCallContext context)
    {
        await foreach (var level in stock.WatchAsync(request.Sku, context.CancellationToken))
            await responses.WriteAsync(new StockReply
            {
                Sku = request.Sku, OnHand = level.OnHand, Reserved = level.Reserved
            });
    }
}

builder.Services.AddGrpc();
app.MapGrpcService<InventoryService>();
`,
      c`
builder.Services.AddGrpc().AddJsonTranscoding();      // Microsoft.AspNetCore.Grpc.JsonTranscoding

var app = builder.Build();
app.UseGrpcWeb(new GrpcWebOptions { DefaultEnabled = true });   // browsers via gRPC-Web
app.MapGrpcService<InventoryService>();

// inventory.proto (importing google/api/annotations.proto):
//   rpc GetStock (StockRequest) returns (StockReply) {
//     option (google.api.http) = { get: "/v1/stock/{sku}" };
//   }
// GET /v1/stock/BEANS-1KG now returns JSON, while gRPC clients keep using HTTP/2 + protobuf.
`,
      c`
var client = new Inventory.InventoryClient(channel);
try
{
    StockReply reply = await client.GetStockAsync(
        new StockRequest { Sku = "BEANS-1KG", Warehouse = "AMS-1" },
        deadline: DateTime.UtcNow.AddSeconds(2),      // the server sees this as context.Deadline
        cancellationToken: ct);
    Console.WriteLine(reply.OnHand);
}
catch (RpcException ex) when (ex.StatusCode == StatusCode.DeadlineExceeded)
{
    logger.LogWarning("Inventory did not answer within 2 s; showing cached stock");
}
`,
      c`
builder.Services.AddGrpcClient<Inventory.InventoryClient>(o =>
    {
        o.Address = new Uri("https://inventory.internal:5001");
    })
    .EnableCallContextPropagation()     // forwards deadline and cancellation of the incoming call
    .AddStandardResilienceHandler();

public sealed class CheckoutService(Inventory.InventoryClient inventory)
{
    public async Task<bool> IsInStockAsync(string sku, CancellationToken ct)
    {
        var reply = await inventory.GetStockAsync(new StockRequest { Sku = sku }, cancellationToken: ct);
        return reply.OnHand - reply.Reserved > 0;
    }
}
`
    ]
  },

  'blazor': {
    details: [
      "Blazor builds web UI from **Razor components**: `.razor` files that combine HTML markup with C# code. Components are reusable, accept parameters, raise events, use dependency injection and have lifecycle methods. Since .NET 8, a single 'Blazor Web App' can mix several rendering modes, choosing per page or per component where the code runs.",
      "### Render modes",
      "**Static server-side rendering** renders components to HTML on the server for each request, with no interactivity: fast, SEO-friendly and cheap, ideal for content and catalog pages. Enhanced navigation and streaming rendering make it feel smooth. **Interactive Server** keeps the component running on the server; UI events travel over a SignalR connection (a circuit) and DOM updates come back as diffs. It starts instantly and keeps code and data on the server, but needs a persistent connection and server memory per user.",
      "### WebAssembly and Auto",
      "**Interactive WebAssembly** downloads the .NET runtime and your app to the browser and runs everything there, which allows offline use and removes per-user server state, at the cost of a larger first download and the need to call APIs over HTTP for data. **Interactive Auto** starts with Interactive Server for the first visit while the WebAssembly bundle downloads in the background, then uses WebAssembly on later visits.",
      "### Components in practice",
      "Parameters (`[Parameter]`) pass data into components, `EventCallback<T>` passes events out, and `[EditorRequired]` makes required parameters explicit. Lifecycle methods such as `OnInitializedAsync` and `OnParametersSetAsync` load data, and `StateHasChanged` triggers re-rendering when state changes outside an event handler. Forms use `EditForm` with validation, and the same components can run in any render mode, with some care about where services such as `DbContext` are available."
    ],
    examples: [
      { name: 'ProductPage.razor', lang: 'text', src: c`
@page "/products/{Id:int}"
@inject ShopDb Db

@* No @rendermode: static SSR. Rendered once on the server as plain HTML. *@
<PageTitle>@(product?.Name ?? "Product not found")</PageTitle>

@if (product is null)
{
    <p>We could not find that product.</p>
}
else
{
    <h1>@product.Name</h1>
    <p>@product.Price.ToString("C")</p>
    <p>@product.Description</p>
}

@code {
    [Parameter] public int Id { get; set; }
    private Product? product;

    protected override async Task OnInitializedAsync() =>
        product = await Db.Products.FindAsync(Id);
}
` },
      { name: 'Cart.razor', lang: 'text', src: c`
@page "/cart"
@rendermode InteractiveServer
@inject CartService Carts

@foreach (var line in cart.Lines)
{
    <div class="line">
        @line.Name x @line.Quantity
        <button @onclick="() => IncreaseAsync(line)">+</button>
    </div>
}
<p>Total: @cart.Total.ToString("C")</p>

@code {
    private Cart cart = new();

    protected override async Task OnInitializedAsync() => cart = await Carts.GetCurrentAsync();

    // Runs on the server; only the changed DOM is sent to the browser over SignalR
    private async Task IncreaseAsync(CartLine line) =>
        cart = await Carts.SetQuantityAsync(line.Sku, line.Quantity + 1);
}
` },
      { name: 'SubscriptionPlanner.razor', lang: 'text', src: c`
@page "/subscription"
@rendermode InteractiveWebAssembly
@inject HttpClient Http

@* Runs entirely in the browser: instant feedback while dragging, no server round trips *@
<input type="range" min="1" max="12" @bind="cupsPerDay" @bind:event="oninput" />
<p>@cupsPerDay cups a day is about @(cupsPerDay * 12 * 30 / 1000.0) kg of beans a month</p>

<button @onclick="SaveAsync">Start subscription</button>

@code {
    private int cupsPerDay = 3;

    // Data access goes through the API over HTTP
    private async Task SaveAsync() =>
        await Http.PostAsJsonAsync("api/subscriptions", new { cupsPerDay });
}
` },
      c`
// Program.cs of a Blazor Web App that supports every render mode
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents()
    .AddInteractiveWebAssemblyComponents();

var app = builder.Build();
app.MapStaticAssets();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode()
    .AddInteractiveWebAssemblyRenderMode()
    .AddAdditionalAssemblies(typeof(Shop.Client._Imports).Assembly);
app.Run();

// In a component: @rendermode InteractiveAuto
// First visit: interactive at once over a SignalR circuit while the WASM bundle downloads.
// Later visits: runs in the browser from the cached bundle.
`,
      { name: 'ProductCard.razor', lang: 'text', src: c`
<article class="card">
    <h3>@Product.Name</h3>
    <p>@Product.Price.ToString("C")</p>
    <button disabled="@(!Product.InStock)" @onclick="() => OnAddToCart.InvokeAsync(Product)">
        Add to cart
    </button>
</article>

@code {
    [Parameter, EditorRequired] public ProductDto Product { get; set; } = default!;
    [Parameter] public EventCallback<ProductDto> OnAddToCart { get; set; }
}

@* Usage in a page:
   @foreach (var p in products)
   {
       <ProductCard Product="p" OnAddToCart="AddToCartAsync" />
   }
*@
` }
    ]
  }
});
