DN.track({
  id: 'distributed',
  title: 'Distributed Systems Patterns',
  ns: 'Architecture.Distributed',
  stage: 'Architecture',
  patterns: true,
  blurb: 'Cloud and microservice patterns: gateways, BFF, sagas, outbox and inbox, retries, circuit breakers, bulkheads, cache-aside, strangler fig, pub/sub, service discovery, sidecars and consistency trade-offs.',
  topics: [
    {
      id: 'api-gateway',
      title: 'API Gateway',
      level: 2,
      tags: ['gateway', 'microservices', 'routing'],
      summary: 'A single entry point in front of many services. The gateway routes requests and handles cross-cutting concerns (authentication, rate limiting, TLS, caching, request aggregation) so services and clients stay simpler.',
      points: [
        'Clients call one host; the gateway maps paths to internal services.',
        'Centralises token validation, rate limits, CORS and observability at the edge.',
        'Can aggregate several backend calls into one response to reduce client chattiness.',
        'Risk: becoming a bottleneck or a place where business logic accumulates. Keep it thin.',
        '.NET options: YARP (self-built), Ocelot, or managed gateways such as Azure API Management.'
      ],
      use: ['Many services are exposed to external clients.', 'Cross-cutting edge concerns should be handled once.'],
      avoid: ['A single backend service; a reverse proxy or load balancer is enough.'],
      code: [{ src: c`
// YARP gateway with auth and rate limiting applied at the edge
builder.Services.AddAuthentication().AddJwtBearer(o => { o.Authority = "https://login.example.com"; o.Audience = "shop"; });
builder.Services.AddAuthorization(o => o.AddPolicy("customer", p => p.RequireAuthenticatedUser()));
builder.Services.AddRateLimiter(o => o.AddFixedWindowLimiter("edge", w => { w.PermitLimit = 100; w.Window = TimeSpan.FromSeconds(1); }));
builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapReverseProxy();       // routes: /orders/** -> ordering, /catalog/** -> catalog
app.Run();
` }],
      real: 'YARP powers several Microsoft services and is the usual way to build a gateway in .NET; Azure API Management and Ocelot are alternatives.',
      qa: [['What concerns typically belong in an API gateway?', 'Routing, authentication and token validation, rate limiting, TLS termination, CORS, caching, request aggregation and edge observability, but not business logic.']],
      related: ['yarp', 'backend-for-frontend', 'rate-limiting', 'service-discovery']
    },
    {
      id: 'backend-for-frontend',
      title: 'Backend for Frontend (BFF)',
      level: 2,
      tags: ['bff', 'frontend', 'security'],
      summary: 'Give each client type (web SPA, mobile app) its own backend tailored to its needs. In security terms, a BFF keeps OAuth tokens on the server and gives the browser only a secure session cookie.',
      points: [
        'The BFF aggregates and reshapes data from downstream services for one specific UI.',
        'For SPAs, the BFF handles OpenID Connect login, stores tokens server-side, and proxies API calls with the access token attached.',
        'Browser JavaScript never sees tokens, which removes token theft via XSS and localStorage.',
        'Owned by the frontend team, so UI changes do not wait on backend teams.',
        'Libraries: Duende BFF, or YARP plus cookie and OpenID Connect authentication.'
      ],
      use: ['Different clients need very different payloads.', 'You have a browser SPA that would otherwise store tokens in JavaScript.'],
      avoid: ['One simple client and one API that already fits it.'],
      code: [{ src: c`
builder.Services.AddAuthentication(o =>
    {
        o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
        o.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
    })
    .AddCookie(o => { o.Cookie.SameSite = SameSiteMode.Strict; o.Cookie.SecurePolicy = CookieSecurePolicy.Always; })
    .AddOpenIdConnect(o =>
    {
        o.Authority = "https://login.example.com";
        o.ClientId = "shop-bff";
        o.ResponseType = "code";
        o.SaveTokens = true;                       // tokens stay in the encrypted server-side cookie/session
        o.Scope.Add("orders.read");
    });

builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddTransforms(t => t.AddRequestTransform(async ctx =>
    {
        var token = await ctx.HttpContext.GetTokenAsync("access_token");
        if (token is not null) ctx.ProxyRequest.Headers.Authorization = new("Bearer", token);
    }));

app.MapReverseProxy().RequireAuthorization();    // SPA calls /api/* with its cookie; BFF adds the token
` }],
      real: 'Duende.BFF and the ASP.NET Core Blazor "BFF" samples implement this; Microsoft recommends the pattern for SPAs using OpenID Connect.',
      qa: [['How does a BFF improve security for single-page apps?', 'It performs the OAuth flow on the server and keeps access tokens there, giving the browser only an HttpOnly secure cookie, so tokens cannot be stolen by JavaScript.']],
      related: ['api-gateway', 'authentication', 'yarp']
    },
    {
      id: 'saga',
      title: 'Saga',
      level: 3,
      tags: ['saga', 'distributed transactions', 'compensation'],
      summary: 'Manage a business process that spans several services as a sequence of local transactions. If a step fails, earlier steps are undone with **compensating actions** instead of a distributed rollback.',
      points: [
        '**Choreography**: each service reacts to events and publishes the next; simple but the flow is implicit.',
        '**Orchestration**: a central saga (state machine) sends commands and tracks state; the flow is explicit and easier to monitor.',
        'Compensations are business actions (refund, release stock), not technical rollbacks; design them per step.',
        'Every step and compensation must be idempotent because messages can be redelivered.',
        'MassTransit state machines, NServiceBus sagas, Wolverine sagas, Dapr workflows and Durable Functions implement sagas in .NET.'
      ],
      use: ['A business transaction spans multiple services or databases.', 'Long-running processes with waiting steps (payment, shipment, approval).'],
      avoid: ['Everything lives in one database: use a local transaction.'],
      code: [{ name: 'Orchestrated saga.cs', src: c`
public sealed class OrderSaga : MassTransitStateMachine<OrderState>
{
    public State AwaitingPayment { get; private set; } = null!;
    public State AwaitingStock { get; private set; } = null!;
    public State Completed { get; private set; } = null!;
    public State Cancelled { get; private set; } = null!;

    public Event<OrderSubmitted> Submitted { get; private set; } = null!;
    public Event<PaymentCaptured> Paid { get; private set; } = null!;
    public Event<PaymentFailed> PaymentFailed { get; private set; } = null!;
    public Event<StockReserved> Reserved { get; private set; } = null!;
    public Event<StockUnavailable> OutOfStock { get; private set; } = null!;

    public OrderSaga()
    {
        InstanceState(x => x.CurrentState);
        Event(() => Submitted, e => e.CorrelateById(m => m.Message.OrderId));
        // ...correlate the other events the same way

        Initially(
            When(Submitted)
                .Then(ctx => ctx.Saga.Total = ctx.Message.Total)
                .Publish(ctx => new CapturePayment(ctx.Saga.CorrelationId, ctx.Saga.Total))
                .TransitionTo(AwaitingPayment));

        During(AwaitingPayment,
            When(Paid).Publish(ctx => new ReserveStock(ctx.Saga.CorrelationId)).TransitionTo(AwaitingStock),
            When(PaymentFailed).Publish(ctx => new NotifyCustomer(ctx.Saga.CorrelationId, "Payment failed")).TransitionTo(Cancelled));

        During(AwaitingStock,
            When(Reserved).Publish(ctx => new ShipOrder(ctx.Saga.CorrelationId)).TransitionTo(Completed),
            When(OutOfStock)
                .Publish(ctx => new RefundPayment(ctx.Saga.CorrelationId, ctx.Saga.Total))     // compensation
                .TransitionTo(Cancelled));
    }
}

public sealed class OrderState : SagaStateMachineInstance
{
    public Guid CorrelationId { get; set; }
    public string CurrentState { get; set; } = "";
    public decimal Total { get; set; }
}
` }],
      real: 'MassTransit automatonymous state machines, NServiceBus sagas, Azure Durable Functions orchestrations and Dapr Workflow are .NET saga implementations.',
      qa: [
        ['What is a compensating action in a saga?', 'A business operation that semantically undoes a completed step (refund a payment, release reserved stock) when a later step fails.'],
        ['Choreography or orchestration: which makes the flow easier to see?', 'Orchestration: a central coordinator holds the process state and sequence, while choreography spreads the flow across services reacting to events.']
      ],
      related: ['outbox', 'idempotent-consumer', 'state', 'transactions', 'messaging-libraries']
    },
    {
      id: 'outbox',
      title: 'Transactional Outbox',
      level: 3,
      tags: ['outbox', 'reliability', 'messaging'],
      summary: 'Avoid the dual-write problem: save the business change and the outgoing message in the same database transaction (into an outbox table), then a separate process publishes outbox rows to the broker.',
      points: [
        'Without it, "save then publish" can lose messages (crash after save) or publish phantom ones (publish then rollback).',
        'The relay publishes pending rows and marks them sent; delivery is at-least-once, so consumers must be idempotent.',
        'Relays poll the table or tail the transaction log (change data capture, for example Debezium).',
        'MassTransit, NServiceBus, Wolverine and CAP provide built-in outboxes for EF Core.',
        'Clean up processed rows on a schedule.'
      ],
      use: ['A state change must reliably produce a message or integration event.'],
      avoid: ['Fire-and-forget notifications where loss is acceptable.'],
      code: [{ src: c`
public sealed class OutboxMessage
{
    public Guid Id { get; init; } = Guid.CreateVersion7();
    public required string Type { get; init; }
    public required string Payload { get; init; }
    public DateTimeOffset OccurredAt { get; init; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ProcessedAt { get; set; }
}

// In the use case: one transaction for the order AND the message
order.Submit();
db.OutboxMessages.Add(new OutboxMessage
{
    Type = nameof(OrderSubmittedIntegrationEvent),
    Payload = JsonSerializer.Serialize(new OrderSubmittedIntegrationEvent(order.Id.Value, order.Total.Amount))
});
await db.SaveChangesAsync(ct);

// Relay: a BackgroundService publishing pending rows
public sealed class OutboxRelay(IServiceScopeFactory scopes, IMessageBus bus) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<ShopDb>();
            var batch = await db.OutboxMessages.Where(m => m.ProcessedAt == null)
                .OrderBy(m => m.OccurredAt).Take(100).ToListAsync(ct);

            foreach (var msg in batch)
            {
                await bus.PublishAsync(msg.Type, msg.Payload, messageId: msg.Id, ct);   // at-least-once
                msg.ProcessedAt = DateTimeOffset.UtcNow;
            }
            await db.SaveChangesAsync(ct);
        }
    }
}
` }],
      real: 'MassTransit `AddEntityFrameworkOutbox`, NServiceBus Outbox, Wolverine durable outbox and DotNetCore.CAP implement the pattern for .NET.',
      qa: [['What is the dual-write problem the outbox solves?', 'Writing to the database and publishing to a broker are two separate operations that cannot share a transaction, so a crash between them leaves the systems inconsistent.']],
      related: ['idempotent-consumer', 'saga', 'unit-of-work', 'domain-events', 'background-services']
    },
    {
      id: 'idempotent-consumer',
      title: 'Idempotent consumer (Inbox)',
      level: 3,
      tags: ['idempotency', 'inbox', 'at-least-once'],
      summary: 'Message brokers deliver at least once, so a consumer may see the same message twice. An idempotent consumer records processed message IDs (an inbox table) or makes the operation naturally repeatable, so duplicates have no extra effect.',
      points: [
        'Store the message ID in an inbox table in the same transaction as the business change; skip messages already recorded.',
        'Natural idempotency: "set status to Paid" is repeatable; "add 10 to balance" is not.',
        'HTTP APIs use an `Idempotency-Key` header for the same reason when clients retry POSTs.',
        'Use a unique constraint so concurrent duplicates fail safely.',
        'Keep inbox entries long enough to cover the broker\'s redelivery window.'
      ],
      use: ['Any message consumer or retried API operation with side effects.'],
      avoid: ['Never: assume duplicates will happen.'],
      code: [{ src: c`
public sealed class PaymentCapturedConsumer(ShopDb db) : IConsumer<PaymentCaptured>
{
    public async Task Consume(ConsumeContext<PaymentCaptured> ctx)
    {
        var messageId = ctx.MessageId ?? throw new InvalidOperationException("Message id required");
        if (await db.InboxMessages.AnyAsync(m => m.Id == messageId, ctx.CancellationToken))
            return;                                              // duplicate: already handled

        var order = await db.Orders.FindAsync([ctx.Message.OrderId], ctx.CancellationToken);
        order!.MarkPaid(ctx.Message.TransactionId);

        db.InboxMessages.Add(new InboxMessage(messageId, DateTimeOffset.UtcNow));   // unique key on Id
        await db.SaveChangesAsync(ctx.CancellationToken);       // business change + inbox in one transaction
    }
}

// HTTP flavour: Idempotency-Key header
app.MapPost("/payments", async ([FromHeader(Name = "Idempotency-Key")] string key, PaymentRequest req, IPaymentService svc, IDistributedCache cache) =>
{
    if (await cache.GetStringAsync($"idem:{key}") is { } previous) return Results.Content(previous, "application/json");
    var result = await svc.ChargeAsync(req);
    var json = JsonSerializer.Serialize(result);
    await cache.SetStringAsync($"idem:{key}", json, new() { AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(24) });
    return Results.Content(json, "application/json");
});
` }],
      real: 'MassTransit and NServiceBus offer inbox/outbox features for deduplication; Stripe\'s API popularised the `Idempotency-Key` header that many .NET APIs copy.',
      qa: [['Why must message consumers be idempotent even with a reliable broker?', 'Brokers guarantee at-least-once delivery: after timeouts, crashes or retries the same message can be delivered again, and processing it twice must not duplicate effects.']],
      related: ['outbox', 'messaging-libraries', 'retry-backoff', 'saga']
    },
    {
      id: 'circuit-breaker',
      title: 'Circuit Breaker',
      level: 2,
      tags: ['resilience', 'circuit breaker', 'fault tolerance'],
      summary: 'Stop calling a dependency that keeps failing. After too many failures the circuit **opens** and calls fail fast; after a cool-down it goes **half-open** to test with a few calls, and **closes** again on success.',
      points: [
        'Protects your service from waiting on a dead dependency (threads, sockets, latency) and gives the dependency room to recover.',
        'States: Closed (normal), Open (fail fast), Half-open (trial calls).',
        'Tune by failure ratio over a sampling window with a minimum throughput, not by a raw count.',
        'Pair with fallbacks (cached data, default response) and good error messages.',
        'Polly v8 and `AddStandardResilienceHandler()` provide it for .NET.'
      ],
      use: ['Calls to remote dependencies that can fail or hang.'],
      avoid: ['In-process calls or operations where failing fast gives no benefit.'],
      code: [{ src: c`
builder.Services.AddHttpClient<RecommendationsClient>(c => c.BaseAddress = new Uri("http://recommendations"))
    .AddResilienceHandler("recs", b =>
    {
        b.AddTimeout(TimeSpan.FromSeconds(2));
        b.AddCircuitBreaker(new HttpCircuitBreakerStrategyOptions
        {
            FailureRatio = 0.5,                      // open when half the calls fail
            MinimumThroughput = 20,                  // ...out of at least 20 calls
            SamplingDuration = TimeSpan.FromSeconds(30),
            BreakDuration = TimeSpan.FromSeconds(15) // then try again (half-open)
        });
    });

public sealed class HomePageService(RecommendationsClient recs, ILogger<HomePageService> log)
{
    public async Task<IReadOnlyList<Product>> GetRecommendationsAsync(Guid userId, CancellationToken ct)
    {
        try { return await recs.ForUserAsync(userId, ct); }
        catch (BrokenCircuitException)
        {
            log.LogWarning("Recommendations circuit open; showing bestsellers");
            return Bestsellers.Cached;               // fallback
        }
    }
}
` }],
      real: 'Polly\'s circuit breaker strategy, used by Microsoft.Extensions.Http.Resilience, is the standard .NET implementation.',
      qa: [['What happens in the half-open state of a circuit breaker?', 'After the break duration, a limited number of trial calls are allowed; if they succeed the circuit closes, if they fail it opens again.']],
      related: ['retry-backoff', 'bulkhead', 'polly-resilience', 'httpclient-factory']
    },
    {
      id: 'retry-backoff',
      title: 'Retry with exponential backoff',
      level: 2,
      tags: ['retry', 'backoff', 'jitter', 'transient faults'],
      summary: 'Retry transient failures (timeouts, 503s, deadlocks) after increasing delays with random jitter, and give up after a few attempts. Retrying the wrong things, or too aggressively, makes outages worse.',
      points: [
        'Retry only transient errors: network failures, 408, 429, 5xx; never 400 or 404.',
        'Only retry idempotent operations, or use idempotency keys for non-idempotent ones.',
        'Exponential backoff with jitter (for example 200 ms, 400 ms, 800 ms, each randomised) prevents synchronised retry storms.',
        'Honour `Retry-After` headers from 429 and 503 responses.',
        'Retries at several layers multiply (3 x 3 x 3 = 27 calls); retry at one layer, usually the outermost client.'
      ],
      use: ['Remote calls that occasionally fail for transient reasons.'],
      avoid: ['Non-idempotent operations without idempotency keys.', 'Errors that will never succeed on retry (validation, auth).'],
      code: [{ src: c`
var pipeline = new ResiliencePipelineBuilder<HttpResponseMessage>()
    .AddRetry(new RetryStrategyOptions<HttpResponseMessage>
    {
        MaxRetryAttempts = 3,
        Delay = TimeSpan.FromMilliseconds(200),
        BackoffType = DelayBackoffType.Exponential,
        UseJitter = true,
        ShouldHandle = new PredicateBuilder<HttpResponseMessage>()
            .Handle<HttpRequestException>()
            .HandleResult(r => r.StatusCode is HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests
                                || (int)r.StatusCode >= 500),
        DelayGenerator = args =>
            ValueTask.FromResult(args.Outcome.Result?.Headers.RetryAfter?.Delta)   // honour Retry-After
    })
    .Build();

var response = await pipeline.ExecuteAsync(async ct => await http.GetAsync("/inventory/MUG-1", ct), cancellationToken);

// EF Core: built-in retries for transient SQL errors
builder.Services.AddDbContext<ShopDb>(o => o.UseSqlServer(conn, sql => sql.EnableRetryOnFailure(maxRetryCount: 5)));
` }],
      real: 'Polly retry strategies, `AddStandardResilienceHandler()`, EF Core `EnableRetryOnFailure` and the Azure SDK retry policies all implement backoff with jitter.',
      qa: [['Why add jitter to exponential backoff?', 'So that many clients that failed at the same moment do not all retry at the same moments, which would create synchronised load spikes on the recovering service.']],
      related: ['circuit-breaker', 'polly-resilience', 'idempotent-consumer', 'bulkhead']
    },
    {
      id: 'bulkhead',
      title: 'Bulkhead',
      level: 3,
      tags: ['bulkhead', 'isolation', 'resilience'],
      summary: 'Isolate resources into separate pools, like watertight compartments in a ship, so one slow or failing dependency cannot consume every thread, connection or worker and sink the whole service.',
      points: [
        'Limit concurrent calls per dependency (a concurrency limiter or `SemaphoreSlim`).',
        'Separate connection pools, queues or even deployments for critical and non-critical workloads.',
        'When a compartment is full, reject quickly (fail fast) or queue with a small limit.',
        'Polly v8 uses the concurrency limiter (`AddConcurrencyLimiter`) for bulkhead isolation.'
      ],
      use: ['One dependency is slower or less reliable than others and shares resources with critical paths.'],
      avoid: ['Single-dependency services where isolation buys nothing.'],
      code: [{ src: c`
// At most 10 concurrent calls to the slow reporting service, 20 queued; the rest fail fast
builder.Services.AddResiliencePipeline("reports", b => b
    .AddConcurrencyLimiter(permitLimit: 10, queueLimit: 20)
    .AddTimeout(TimeSpan.FromSeconds(10)));

// Separate rate-limited endpoint group so heavy exports cannot starve checkout
builder.Services.AddRateLimiter(o => o.AddConcurrencyLimiter("exports", c => { c.PermitLimit = 4; c.QueueLimit = 0; }));
app.MapGet("/exports/{id}", ExportAsync).RequireRateLimiting("exports");
` }],
      real: 'Polly concurrency limiter (built on System.Threading.RateLimiting), ASP.NET Core concurrency rate limiters and separate `HttpClient` handler pools per named client provide bulkhead isolation.',
      qa: [['What failure does the Bulkhead pattern contain?', 'Resource exhaustion: a slow dependency tying up all threads or connections, which would otherwise make unrelated features fail too.']],
      related: ['circuit-breaker', 'rate-limiting', 'retry-backoff']
    },
    {
      id: 'cache-aside',
      title: 'Cache-Aside',
      level: 2,
      tags: ['caching', 'cache-aside', 'performance'],
      summary: 'The application looks in the cache first; on a miss it loads from the data store, puts the result in the cache, and returns it. Writes update the store and invalidate (or update) the cache entry.',
      points: [
        'The cache holds only data that is actually requested, filled lazily.',
        'Always set an expiry so stale data eventually disappears.',
        'Invalidate on write; deleting the key is usually safer than updating it.',
        'Protect against stampedes (many concurrent misses) with locking or `HybridCache`.',
        'The cache is an optimisation: the app must work, slower, if it is unavailable.'
      ],
      use: ['Read-heavy data that changes infrequently and tolerates brief staleness.'],
      avoid: ['Data that must always be perfectly fresh, or is unique per request.'],
      code: [{ src: c`
public sealed class ProductReader(HybridCache cache, ShopDb db)
{
    public ValueTask<ProductDto?> GetAsync(int id, CancellationToken ct) =>
        cache.GetOrCreateAsync(
            $"product:{id}",
            async token => await db.Products.AsNoTracking()
                .Where(p => p.Id == id)
                .Select(p => new ProductDto(p.Id, p.Name, p.Price))
                .FirstOrDefaultAsync(token),
            new HybridCacheEntryOptions { Expiration = TimeSpan.FromMinutes(10) },
            tags: ["products"],
            cancellationToken: ct);
}

public sealed class ProductWriter(HybridCache cache, ShopDb db)
{
    public async Task UpdatePriceAsync(int id, decimal price, CancellationToken ct)
    {
        await db.Products.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Price, price), ct);
        await cache.RemoveAsync($"product:{id}", ct);        // invalidate after the write
    }
}
` }],
      real: '`HybridCache.GetOrCreateAsync`, `IMemoryCache.GetOrCreateAsync` and the Azure Architecture Center\'s cache-aside guidance are the standard .NET approach.',
      qa: [['In cache-aside, what should happen to the cache when data is updated?', 'Update the data store first, then invalidate (delete) the cache entry so the next read reloads fresh data.']],
      related: ['web-caching', 'redis-cache', 'memory-caching']
    },
    {
      id: 'strangler-fig',
      title: 'Strangler Fig',
      level: 2,
      tags: ['migration', 'legacy', 'modernisation'],
      summary: 'Modernise a legacy system incrementally: put a facade or proxy in front of it, build new functionality alongside, and route features to the new implementation one by one until the old system can be retired.',
      points: [
        'Avoids the risky big-bang rewrite; value ships continuously.',
        'A routing layer (YARP, API gateway) decides per path or per feature which system answers.',
        'Shared data is the hardest part: sync data between old and new, or move ownership feature by feature.',
        'Feature flags and canary routing let you switch back quickly.',
        'Microsoft\'s guidance for migrating ASP.NET (Framework) to ASP.NET Core uses exactly this approach with YARP.'
      ],
      use: ['A large legacy system must be replaced while it stays in production.'],
      avoid: ['Small systems that can be rewritten and cut over in one step.'],
      code: [{ name: 'appsettings.json', lang: 'json', src: c`
{
  "ReverseProxy": {
    "Routes": {
      "new-catalog": { "ClusterId": "core", "Match": { "Path": "/catalog/{**rest}" } },
      "new-cart":    { "ClusterId": "core", "Match": { "Path": "/cart/{**rest}" } },
      "everything-else": { "ClusterId": "legacy", "Match": { "Path": "{**catch-all}" }, "Order": 1000 }
    },
    "Clusters": {
      "core":   { "Destinations": { "a": { "Address": "http://shop-core:8080" } } },
      "legacy": { "Destinations": { "a": { "Address": "http://legacy-aspnet-framework" } } }
    }
  }
}
` }],
      real: 'Microsoft\'s System.Web adapters and YARP-based incremental migration from ASP.NET Framework to ASP.NET Core are an official strangler-fig toolkit.',
      qa: [['Why is the Strangler Fig approach safer than a big-bang rewrite?', 'The legacy system keeps running while features move over one at a time, so each step is small, testable, reversible and delivers value early.']],
      related: ['yarp', 'api-gateway', 'feature-flags', 'facade']
    },
    {
      id: 'pub-sub',
      title: 'Publish/subscribe and competing consumers',
      level: 2,
      tags: ['messaging', 'pub-sub', 'queues', 'events'],
      summary: 'Publishers send messages to a topic without knowing the subscribers; every subscription gets its own copy. Within one subscription, several consumer instances share the work (**competing consumers**), which scales processing horizontally.',
      points: [
        '**Queue**: one message, one consumer (work distribution). **Topic**: one message, every subscription (fan-out).',
        'Brokers: RabbitMQ (exchanges), Azure Service Bus (topics and subscriptions), Amazon SNS plus SQS, Kafka (consumer groups).',
        'Competing consumers scale out by adding instances; ordering is only guaranteed per partition or session.',
        'Dead-letter queues hold messages that keep failing for inspection and replay.',
        'Design for at-least-once delivery: consumers must be idempotent.'
      ],
      use: ['Several independent services react to the same event.', 'Background work must scale and survive restarts.'],
      avoid: ['The caller needs an immediate answer (use a synchronous API).'],
      code: [{ name: 'Azure Service Bus', src: c`
// Publisher
await using var client = new ServiceBusClient(connectionString);
ServiceBusSender sender = client.CreateSender("orders");                     // topic
await sender.SendMessageAsync(new ServiceBusMessage(BinaryData.FromObjectAsJson(new OrderPlaced(orderId, total)))
{
    MessageId = orderId.ToString(),                                           // enables duplicate detection
    Subject = nameof(OrderPlaced)
}, ct);

// Subscriber: run several instances = competing consumers on the same subscription
ServiceBusProcessor processor = client.CreateProcessor("orders", "email-service",
    new ServiceBusProcessorOptions { MaxConcurrentCalls = 8, AutoCompleteMessages = false });

processor.ProcessMessageAsync += async args =>
{
    var evt = args.Message.Body.ToObjectFromJson<OrderPlaced>();
    await emailSender.SendConfirmationAsync(evt!.OrderId, args.CancellationToken);
    await args.CompleteMessageAsync(args.Message);                           // ack only after success
};
processor.ProcessErrorAsync += args => { logger.LogError(args.Exception, "Bus error"); return Task.CompletedTask; };
await processor.StartProcessingAsync(ct);
` }],
      real: 'Azure.Messaging.ServiceBus, RabbitMQ.Client and Confluent.Kafka are the raw SDKs; MassTransit, Wolverine and NServiceBus add conventions on top. In-process, `Channel<T>` gives the same producer/consumer shape.',
      qa: [['What is the difference between a queue and a topic?', 'A queue delivers each message to one consumer (work distribution); a topic delivers a copy of each message to every subscription (fan-out).']],
      related: ['messaging-libraries', 'observer', 'channels', 'idempotent-consumer', 'domain-events']
    },
    {
      id: 'service-discovery',
      title: 'Service discovery',
      level: 2,
      tags: ['service discovery', 'dns', 'kubernetes', 'aspire'],
      summary: 'Services find each other by logical name instead of hard-coded addresses, because instances come and go. The platform (Kubernetes DNS, Consul) or a library resolves names to healthy endpoints.',
      points: [
        'In Kubernetes, a Service gives a stable DNS name (`http://orders`) in front of changing pods.',
        '`Microsoft.Extensions.ServiceDiscovery` lets `HttpClient` use logical names (`https+http://catalog`) resolved from configuration, DNS SRV or other providers.',
        'Aspire wires service discovery automatically from `WithReference` in the AppHost.',
        'Combine with health checks so traffic only reaches healthy instances.'
      ],
      use: ['Services scale dynamically and addresses change.'],
      avoid: ['A fixed, small set of endpoints behind a load balancer.'],
      code: [{ src: c`
builder.Services.AddServiceDiscovery();
builder.Services.ConfigureHttpClientDefaults(http =>
{
    http.AddServiceDiscovery();
    http.AddStandardResilienceHandler();
});

builder.Services.AddHttpClient<CatalogClient>(c => c.BaseAddress = new Uri("https+http://catalog"));
// "catalog" resolves from configuration such as:
// "Services": { "catalog": { "https": ["https://catalog-1:8443", "https://catalog-2:8443"] } }
` }],
      real: 'Microsoft.Extensions.ServiceDiscovery (used by Aspire service defaults), Kubernetes DNS, Consul and Dapr name resolution are common options for .NET services.',
      qa: [['What does the scheme "https+http://catalog" mean in .NET service discovery?', 'Resolve the logical service name catalog, preferring HTTPS endpoints and falling back to HTTP if none are available.']],
      related: ['aspire', 'api-gateway', 'health-checks']
    },
    {
      id: 'sidecar',
      title: 'Sidecar',
      level: 3,
      tags: ['sidecar', 'dapr', 'service mesh'],
      summary: 'Deploy helper functionality (proxying, mTLS, telemetry, configuration, pub/sub abstraction) as a separate process or container next to each service instance, sharing its lifecycle, instead of embedding it as a library.',
      points: [
        'Language-agnostic: every service gets the same capability regardless of its stack.',
        'Service meshes (Istio, Linkerd) use sidecar proxies for mTLS, retries and traffic shaping.',
        '**Dapr** runs as a sidecar exposing building blocks (state, pub/sub, bindings, workflows, secrets) over HTTP or gRPC with a .NET SDK.',
        'Costs: extra resource usage, latency and operational moving parts.'
      ],
      use: ['Many services in different languages need the same infrastructure capabilities.', 'Platform teams want to manage concerns centrally.'],
      avoid: ['A handful of .NET services where a NuGet library is simpler.'],
      code: [{ name: 'Dapr pub/sub', src: c`
builder.Services.AddDaprClient();
var app = builder.Build();
app.UseCloudEvents();
app.MapSubscribeHandler();

// Publish through the sidecar: the broker (Redis, Service Bus, Kafka...) is configuration, not code
app.MapPost("/orders", async (Order order, DaprClient dapr) =>
{
    await dapr.PublishEventAsync("pubsub", "order-placed", order);
    return Results.Accepted();
});

// Subscribe
app.MapPost("/on-order-placed", (Order order) => Results.Ok())
   .WithTopic("pubsub", "order-placed");
` }],
      real: 'Dapr (with the Dapr .NET SDK), Istio and Linkerd sidecars, and the OpenTelemetry Collector run as sidecars next to .NET services in Kubernetes.',
      qa: [['What is the main advantage of the sidecar pattern over a shared library?', 'The capability runs in a separate process, so it works the same for services written in any language and can be upgraded independently of the application.']],
      related: ['service-discovery', 'pub-sub', 'opentelemetry']
    },
    {
      id: 'cap-consistency',
      title: 'CAP and eventual consistency',
      level: 3,
      tags: ['cap', 'consistency', 'distributed systems'],
      summary: 'When a network partition happens, a distributed system must choose between **consistency** (every read sees the latest write) and **availability** (every request gets a response). Most microservice designs choose availability with **eventual consistency**.',
      points: [
        'Partitions are not optional in distributed systems, so the real choice is C or A during a partition.',
        'PACELC extends it: even without partitions, you trade **latency** against consistency.',
        'Eventual consistency: replicas or read models converge after a delay; design UIs and processes to tolerate it.',
        'Techniques: idempotent handlers, versioning, conflict resolution, read-your-writes where it matters.',
        'Keep strong consistency inside an aggregate or service; accept eventual consistency between them.'
      ],
      use: ['Designing data flows across services, replicas or read models.'],
      avoid: ['Pretending a distributed system can be strongly consistent and always available at once.'],
      code: [{ name: 'Example', lang: 'text', src: c`
User places an order
  Ordering service   commits Order (strong consistency inside the service)
  Outbox relay       publishes OrderPlaced
  Search service     updates "My orders" read model ~200 ms later  (eventually consistent)

UI strategy:
  - Return the new order from the POST response and show it immediately (read-your-writes)
  - Label lists as "updating" or poll briefly instead of assuming instant consistency
` }],
      real: 'Azure Cosmos DB exposes five tunable consistency levels (strong, bounded staleness, session, consistent prefix, eventual), a practical view of these trade-offs.',
      qa: [['What does the CAP theorem say?', 'During a network partition, a distributed data system can provide either consistency (all nodes see the same latest data) or availability (every request gets a response), but not both.']],
      related: ['cqrs', 'outbox', 'ddd-aggregates', 'microservices-vs-monolith']
    }
  ]
});
