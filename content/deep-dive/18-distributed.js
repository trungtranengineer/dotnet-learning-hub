DN.deepDive({
  'api-gateway': {
    details: [
      "An API gateway is a single entry point that sits between clients and a set of backend services. Instead of a mobile app knowing the addresses of the catalog, ordering and account services, it calls one host, and the gateway routes each request to the right service, applying shared policies on the way.",
      "### Routing and edge concerns",
      "The basic job is routing: `/api/catalog/**` goes to the catalog service, `/api/orders/**` to ordering. Because every request passes through it, the gateway is also the natural place for cross-cutting **edge** concerns: validating access tokens, rate limiting per client, CORS, TLS termination, request size limits, and consistent logging, metrics and tracing. Backend services can then focus on their business capability, although they should still authorize requests themselves (defence in depth).",
      "### Aggregation",
      "A gateway can also aggregate: one client request fans out to several services in parallel and returns a combined response, so a mobile app on a slow network makes one call for its home screen instead of five. When aggregation becomes specific to one client's screens, it usually belongs in a Backend for Frontend rather than the shared gateway.",
      "### Keep it thin",
      "A gateway is shared infrastructure on the critical path of every request. It must be highly available and scaled with the traffic, and it must not become the place where business rules accumulate: discount logic in gateway scripts couples every team to one deployment and hides rules from the services that own them. In .NET, **YARP** (Yet Another Reverse Proxy, from Microsoft) is a library for building your own gateway in ASP.NET Core, **Ocelot** is a configuration-driven alternative, and managed products such as Azure API Management add developer portals, subscriptions and policies without running the gateway yourself."
    ],
    examples: [
      { name: 'appsettings.json', lang: 'json', src: c`
{
  "ReverseProxy": {
    "Routes": {
      "catalog": { "ClusterId": "catalog", "Match": { "Path": "/api/catalog/{**rest}" } },
      "orders":  { "ClusterId": "orders",  "Match": { "Path": "/api/orders/{**rest}" },
                   "AuthorizationPolicy": "customer", "RateLimiterPolicy": "per-client" }
    },
    "Clusters": {
      "catalog": { "Destinations": { "a": { "Address": "http://catalog:8080/" } } },
      "orders":  { "Destinations": { "a": { "Address": "http://orders-1:8080/" },
                                     "b": { "Address": "http://orders-2:8080/" } } }
    }
  }
}
` },
      c`
// The gateway validates tokens and rate-limits once, for every service behind it (package Yarp.ReverseProxy)
builder.Services.AddAuthentication().AddJwtBearer(o =>
{
    o.Authority = "https://login.example.com";
    o.Audience = "shop-api";
});
builder.Services.AddAuthorization(o => o.AddPolicy("customer", p => p.RequireAuthenticatedUser()));

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("per-client", context => RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: context.User.FindFirstValue("sub") ?? context.Connection.RemoteIpAddress?.ToString() ?? "anonymous",
        factory: _ => new FixedWindowRateLimiterOptions { PermitLimit = 100, Window = TimeSpan.FromMinutes(1) }));
});

builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.WithOrigins("https://shop.example.com").AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

var app = builder.Build();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.MapReverseProxy();     // per-route policies come from the configuration above
app.Run();
`,
      c`
// One call from the mobile app instead of three; the backend calls run in parallel
app.MapGet("/api/mobile/order-summary/{orderId}", async (string orderId, OrdersClient orders,
    ShippingClient shipping, LoyaltyClient loyalty, CancellationToken ct) =>
{
    var orderTask = orders.GetAsync(orderId, ct);
    var trackingTask = shipping.TrackingForOrderAsync(orderId, ct);
    var pointsTask = loyalty.PointsForOrderAsync(orderId, ct);
    await Task.WhenAll(orderTask, trackingTask, pointsTask);

    return Results.Ok(new OrderSummaryResponse(
        orderTask.Result.Reference, orderTask.Result.Total,
        trackingTask.Result?.Status ?? "Not shipped yet",
        pointsTask.Result));
}).RequireAuthorization();
`,
      c`
// Business logic creeping into the gateway: every team now depends on one shared deployment
app.MapReverseProxy(proxy => proxy.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api/orders") && context.User.IsInRole("gold"))
        context.Request.Headers["X-Discount-Percent"] = "10";       // a pricing rule, hidden in infrastructure
    await next();
}));

// Thin: the gateway routes, authenticates and limits. The pricing rule lives in the ordering
// service, which reads the customer's tier from the token and owns the discount logic.
app.MapReverseProxy();
`,
      { lang: 'text', src: c`
YARP (Yarp.ReverseProxy)    a library: your own ASP.NET Core app, configured in JSON or code;
                            full middleware pipeline, custom transforms, high performance
Ocelot                      configuration-driven gateway on ASP.NET Core, with aggregation and
                            built-in rate limiting
Azure API Management        a managed service: developer portal, subscription keys, quotas,
(or AWS API Gateway,        policies in XML, analytics; no gateway process to run yourself
 Kong, Apigee)

Rule of thumb: YARP when the gateway is part of your own platform and needs custom code;
a managed gateway when you publish APIs to external developers.
` }
    ]
  },

  'backend-for-frontend': {
    details: [
      "A Backend for Frontend (BFF) is a server-side component dedicated to one user interface: one for the web shop, another for the mobile app, perhaps a third for the partner portal. Each BFF calls the downstream services and returns exactly what its UI needs, in the shape it needs, instead of every client adapting to one general-purpose API.",
      "### Shaping data for one UI",
      "A mobile home screen needs a compact payload with the last order, three recommendations and a loyalty balance; the web shop's account page needs far more. A BFF aggregates and reshapes data from several services for its screens, reducing round trips and payload size, and shields the UI from changes in service boundaries.",
      "### Security for single-page applications",
      "For browser-based SPAs, the BFF has become the recommended security architecture (see the IETF's OAuth 2.0 for Browser-Based Applications guidance). The BFF is a confidential OpenID Connect client: it performs the login, keeps access and refresh tokens on the server side, and gives the browser only an HttpOnly, Secure, SameSite session cookie. API calls go from the SPA to the BFF, which attaches the access token and forwards them to the APIs. Browser JavaScript never sees a token, so a cross-site scripting bug or a malicious npm package cannot steal one from `localStorage`. (XSS remains serious, since injected script can still make calls while the page is open, but it can no longer exfiltrate long-lived credentials.) Cookie-based calls need CSRF protection, typically SameSite cookies plus a required custom header.",
      "### Ownership and tooling",
      "A BFF is usually owned by the team that builds its frontend, so a new screen does not wait for a backend team to add an endpoint. In .NET, **Duende BFF** packages the security pattern: login and logout endpoints, server-side sessions, token refresh, CSRF protection and API proxying. The same can be assembled from ASP.NET Core cookie and OpenID Connect authentication plus YARP for forwarding."
    ],
    examples: [
      c`
// Mobile BFF: one compact response for the app's home screen, from three services
public sealed record HomeScreen(LastOrderCard? LastOrder, IReadOnlyList<ProductCard> Picks, int LoyaltyPoints);
public sealed record LastOrderCard(string Reference, string Status, DateOnly? ExpectedDelivery);
public sealed record ProductCard(string Sku, string Title, decimal Price, Uri Thumbnail);

app.MapGet("/bff/mobile/home", async (ClaimsPrincipal user, OrdersApi orders, RecommendationsApi recommendations,
    LoyaltyApi loyalty, CancellationToken ct) =>
{
    string customerId = user.FindFirstValue("sub")!;
    var lastOrder = orders.LatestAsync(customerId, ct);
    var picks = recommendations.ForCustomerAsync(customerId, take: 3, ct);
    var points = loyalty.BalanceAsync(customerId, ct);
    await Task.WhenAll(lastOrder, picks, points);

    return new HomeScreen(
        lastOrder.Result is { } o ? new LastOrderCard(o.Reference, o.Status, o.ExpectedDelivery) : null,
        picks.Result.Select(p => new ProductCard(p.Sku, p.Title, p.Price, p.Images[0].Small)).ToList(),
        points.Result);
}).RequireAuthorization();
`,
      c`
// The BFF is the OpenID Connect client; the browser only ever gets a session cookie
builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
})
.AddCookie(o =>
{
    o.Cookie.Name = "__Host-shop";                  // HttpOnly by default, Secure, no Domain attribute
    o.Cookie.SameSite = SameSiteMode.Strict;
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
})
.AddOpenIdConnect(o =>
{
    o.Authority = "https://login.example.com";
    o.ClientId = "shop-web-bff";
    o.ClientSecret = builder.Configuration["Oidc:ClientSecret"];   // a confidential client, unlike a SPA
    o.ResponseType = "code";
    o.SaveTokens = true;                            // tokens kept in the encrypted session, not in the browser's JS
    o.Scope.Add("orders.api");
});

// API calls are proxied with the access token attached (package Yarp.ReverseProxy)
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddTransforms(context => context.AddRequestTransform(async transform =>
    {
        string? token = await transform.HttpContext.GetTokenAsync("access_token");
        if (token is not null)
            transform.ProxyRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
    }));

app.MapReverseProxy().RequireAuthorization();
// For large sessions or server-side revocation, store the session server-side (an ITicketStore).
`,
      { lang: 'text', src: c`
Without a BFF: the SPA holds tokens in JavaScript
  const token = localStorage.getItem("access_token");
  fetch("https://api.example.com/orders", { headers: { Authorization: "Bearer " + token } });
  Any injected script (an XSS bug, a compromised npm package) can read and send away
  the token, and use it from anywhere until it expires.

With a BFF: the SPA calls its own origin; the cookie is HttpOnly
  fetch("/api/orders", { headers: { "X-CSRF": "1" } });
  JavaScript cannot read the cookie, and there is no token in the browser to steal.
  SameSite=Strict plus a required custom header protects against cross-site request forgery.
` },
      { lang: 'text', src: c`
web shop team     owns  web-bff       endpoints shaped for the web pages; changes ship with the frontend
mobile team       owns  mobile-bff    compact payloads, app-version handling, push-notification settings
partner team      owns  partner-bff   bulk ordering and invoices for business customers

Backend services (catalog, ordering, payments, loyalty) expose general, stable APIs.
A new screen needs a new BFF endpoint, which the frontend team can add itself,
instead of a ticket in another team's backlog.
` },
      { lang: 'text', src: c`
                                  Duende BFF                  ASP.NET Core auth + YARP
OpenID Connect login/logout       built-in endpoints          AddOpenIdConnect + your own endpoints
Session cookie                    built-in                    AddCookie
Server-side sessions              built-in (EF Core store)    implement ITicketStore
Access token refresh              automatic                   you implement it
CSRF protection                   requires an X-CSRF header   add your own header check
Proxying API calls                built-in (YARP-based)       YARP + a token transform
Licence                           commercial (free tier for   open source
                                  small organisations)

Either way, the browser receives only a cookie, and tokens stay on the server.
` }
    ]
  },

  'saga': {
    details: [
      "A saga manages a business process that spans several services, each with its own database, where a single ACID transaction is impossible. Placing an order might capture a payment, reserve stock and book a courier. The saga breaks the process into a sequence of local transactions, one per service, and if a later step fails, it runs **compensating actions** for the steps already completed.",
      "### Choreography",
      "In a choreographed saga there is no coordinator: each service listens for events and reacts by doing its part and publishing the next event. Ordering publishes `OrderPlaced`, Payments captures the payment and publishes `PaymentCaptured`, Inventory reserves stock and publishes `StockReserved`. It is simple to start and keeps services decoupled, but the overall flow exists only implicitly across several codebases, which makes it hard to understand, monitor and change once there are more than a few steps.",
      "### Orchestration",
      "In an orchestrated saga, a central coordinator, usually a persistent state machine, sends commands to each participant, waits for replies and decides what happens next, including compensation. The flow is explicit in one place, its current state can be queried ('which orders are waiting for stock?'), and timeouts are easy to add. The cost is a component that knows about every participant.",
      "### Compensation and idempotency",
      "Compensations are **business actions**, not technical rollbacks: a captured payment is refunded (which the customer sees on their statement), reserved stock is released, a courier booking is cancelled, perhaps with a fee. Some steps cannot be undone at all (an email has been sent), so they are placed late in the flow or compensated with a follow-up action. Because messages can be delivered more than once, every step and every compensation must be **idempotent**. In .NET, sagas are implemented with MassTransit state machines, NServiceBus sagas, Wolverine sagas, Dapr Workflow or Azure Durable Functions."
    ],
    examples: [
      c`
// Choreography: each service reacts to an event and publishes the next one (MassTransit consumers)

// Payments service
public sealed class CapturePaymentOnOrderPlaced(IPaymentProvider payments) : IConsumer<OrderPlaced>
{
    public async Task Consume(ConsumeContext<OrderPlaced> context)
    {
        string reference = await payments.CaptureAsync(context.Message.OrderId, context.Message.Total, context.CancellationToken);
        await context.Publish(new PaymentCaptured(context.Message.OrderId, reference));
    }
}

// Inventory service
public sealed class ReserveStockOnPaymentCaptured(StockService stock) : IConsumer<PaymentCaptured>
{
    public async Task Consume(ConsumeContext<PaymentCaptured> context)
    {
        bool reserved = await stock.TryReserveAsync(context.Message.OrderId, context.CancellationToken);
        if (reserved) await context.Publish(new StockReserved(context.Message.OrderId));
        else await context.Publish(new StockUnavailable(context.Message.OrderId));
    }
}
// The whole flow (placed, paid, reserved, shipped) is written down nowhere: it emerges from
// subscriptions spread across services.
`,
      c`
// Orchestration: one persistent state machine drives the flow (MassTransit)
public sealed class OrderState : SagaStateMachineInstance
{
    public Guid CorrelationId { get; set; }
    public string CurrentState { get; set; } = "";
    public decimal Total { get; set; }
    public string? PaymentReference { get; set; }
}

public sealed class OrderSaga : MassTransitStateMachine<OrderState>
{
    public State AwaitingPayment { get; private set; } = null!;
    public State AwaitingStock { get; private set; } = null!;
    public Event<OrderPlaced> Placed { get; private set; } = null!;
    public Event<PaymentCaptured> Paid { get; private set; } = null!;
    public Event<StockReserved> Reserved { get; private set; } = null!;
    public Event<StockUnavailable> OutOfStock { get; private set; } = null!;

    public OrderSaga()
    {
        InstanceState(x => x.CurrentState);
        Event(() => Placed, e => e.CorrelateById(m => m.Message.OrderId));
        Event(() => Paid, e => e.CorrelateById(m => m.Message.OrderId));
        Event(() => Reserved, e => e.CorrelateById(m => m.Message.OrderId));
        Event(() => OutOfStock, e => e.CorrelateById(m => m.Message.OrderId));

        Initially(When(Placed)
            .Then(ctx => ctx.Saga.Total = ctx.Message.Total)
            .Send(new Uri("queue:capture-payment"), ctx => new CapturePayment(ctx.Saga.CorrelationId, ctx.Saga.Total))
            .TransitionTo(AwaitingPayment));

        During(AwaitingPayment, When(Paid)
            .Then(ctx => ctx.Saga.PaymentReference = ctx.Message.PaymentReference)
            .Send(new Uri("queue:reserve-stock"), ctx => new ReserveStock(ctx.Saga.CorrelationId))
            .TransitionTo(AwaitingStock));

        During(AwaitingStock,
            When(Reserved)
                .Publish(ctx => new OrderConfirmed(ctx.Saga.CorrelationId))
                .Finalize(),
            When(OutOfStock)                                          // compensate the completed step
                .Send(new Uri("queue:refund-payment"), ctx => new RefundPayment(ctx.Saga.CorrelationId, ctx.Saga.PaymentReference!, ctx.Saga.Total))
                .Publish(ctx => new OrderCancelled(ctx.Saga.CorrelationId, "Out of stock"))
                .Finalize());

        SetCompletedWhenFinalized();
    }
}
`,
      { lang: 'text', src: c`
Step                          Compensation (a business action, designed per step)
1. Reserve stock              Release the reservation
2. Capture payment            Refund the payment (visible on the customer's statement;
                              a "delete payments row" rollback does not return the money)
3. Book courier               Cancel the booking (the carrier may charge a fee)
4. Send confirmation email    Cannot be undone: send a cancellation email instead,
                              which is why notifications usually come last

If step 3 fails: refund the payment, then release the stock, in reverse order.
` },
      c`
// A compensation that is safe to run twice: messages can be redelivered
public sealed class RefundPaymentConsumer(PaymentsDb db, IPaymentProvider provider) : IConsumer<RefundPayment>
{
    public async Task Consume(ConsumeContext<RefundPayment> context)
    {
        var m = context.Message;
        if (await db.Refunds.AnyAsync(r => r.OrderId == m.OrderId, context.CancellationToken))
            return;                                               // already refunded: do nothing

        // If the process crashes after this call but before SaveChanges, the message is redelivered;
        // the provider's idempotency key stops it from refunding a second time.
        string refundId = await provider.RefundAsync(m.PaymentReference, m.Amount,
            idempotencyKey: $"refund-{m.OrderId}", context.CancellationToken);

        db.Refunds.Add(new Refund(m.OrderId, refundId, m.Amount));
        await db.SaveChangesAsync(context.CancellationToken);
    }
}
`,
      { lang: 'text', src: c`
MassTransit           state machines (as above); saga state in EF Core, Redis, MongoDB...
                      v8 is open source; v9 requires a commercial licence
NServiceBus           Saga<TData> classes with timeouts; commercial, with tooling (ServicePulse)
Wolverine             sagas as plain classes with Handle methods; state stored via Marten or EF Core
Dapr Workflow         code-first workflows (async C# methods) executed durably by the Dapr sidecar
Durable Functions     orchestrator functions in Azure Functions; replay-based, built-in timers

All of them persist saga state, correlate messages to the right instance, and support timeouts
("cancel the order if payment does not arrive within 30 minutes").
` }
    ]
  },

  'outbox': {
    details: [
      "The transactional outbox pattern solves a deceptively simple problem: a service must update its database and publish a message, and both must happen or neither. Databases and message brokers do not share transactions (distributed two-phase commit is rarely available or desirable), so any naive ordering of the two operations can fail halfway.",
      "### The failure modes",
      "If the service saves the order and then publishes `OrderPlaced`, a crash, deployment or broker outage between the two loses the message forever: the order exists, but warehouse and email never hear about it. If it publishes first and then saves, a failed save (a constraint violation, a deadlock) leaves a **phantom message** describing an order that does not exist. Retrying does not fix either case reliably.",
      "### Write to the outbox, relay later",
      "With an outbox, the service inserts the message into an `outbox` table **in the same database transaction** as the business change. Either both commit or neither does. A separate relay process reads pending rows, publishes them to the broker and marks them as sent. If the relay crashes after publishing but before marking a row, it publishes that row again after restarting, so delivery is **at-least-once** and consumers must be idempotent.",
      "### Relays, libraries and housekeeping",
      "Relays either **poll** the table (simple, slight delay, adds some database load) or **tail the transaction log** with change data capture, as Debezium does for PostgreSQL, MySQL and SQL Server (low latency, more infrastructure). You rarely need to build this yourself: MassTransit, NServiceBus, Wolverine and DotNetCore.CAP all provide EF Core outboxes that hook into `SaveChanges`. Outbox tables grow with every message, so delete or archive processed rows on a schedule."
    ],
    examples: [
      c`
// Save, then publish: a crash or broker outage in between loses the message
db.Orders.Add(order);
await db.SaveChangesAsync(ct);
await bus.Publish(new OrderPlacedV1(order.Id, order.CustomerId, order.Total), ct);   // never sent if we die here

// Publish, then save: a failed save leaves a "phantom" message about an order that does not exist
await bus.Publish(new OrderPlacedV1(order.Id, order.CustomerId, order.Total), ct);
db.Orders.Add(order);
await db.SaveChangesAsync(ct);          // unique constraint violation: the warehouse now ships a ghost order

// Outbox: the message is a row, committed in the SAME transaction as the order
db.Orders.Add(order);
db.OutboxMessages.Add(OutboxMessage.From(new OrderPlacedV1(order.Id, order.CustomerId, order.Total)));
await db.SaveChangesAsync(ct);          // both or neither
`,
      c`
public sealed class OutboxRelay(IServiceScopeFactory scopes, IMessagePublisher publisher, ILogger<OutboxRelay> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<ShopDb>();

            var pending = await db.OutboxMessages
                .Where(m => m.ProcessedAt == null)
                .OrderBy(m => m.OccurredAt)
                .Take(100)
                .ToListAsync(ct);

            foreach (var message in pending)
            {
                await publisher.PublishAsync(message.Type, message.Payload, messageId: message.Id, ct);
                message.ProcessedAt = DateTimeOffset.UtcNow;
                await db.SaveChangesAsync(ct);   // a crash before this line means it is published again:
            }                                    // at-least-once delivery, so consumers must be idempotent
            if (pending.Count > 0) logger.LogDebug("Relayed {Count} outbox messages", pending.Count);
        }
    }
}
// Running several relay instances? Claim rows with SELECT ... FOR UPDATE SKIP LOCKED, or run just one.
`,
      { lang: 'text', src: c`
Polling relay                                Change data capture (log tailing)
SELECT pending rows every N ms               reads the database's transaction log (PostgreSQL WAL,
                                             MySQL binlog, SQL Server CDC) and streams new outbox rows
simple: a BackgroundService and a query      more infrastructure: Debezium on Kafka Connect, or a cloud
                                             service; needs log access and monitoring
latency: up to the polling interval          latency: typically sub-second
adds query load to the database              no extra queries; the log is read anyway for replication

Start with polling (or a library's built-in relay); move to CDC when volume or latency demands it.
` },
      c`
// MassTransit's EF Core outbox: Publish/Send calls are stored in the outbox and sent after SaveChanges
builder.Services.AddMassTransit(x =>
{
    x.AddEntityFrameworkOutbox<ShopDb>(o =>
    {
        o.UsePostgres();
        o.UseBusOutbox();                          // capture messages published outside consumers too
        o.QueryDelay = TimeSpan.FromSeconds(1);    // how often the built-in relay polls
    });
    x.UsingRabbitMq((context, cfg) => cfg.ConfigureEndpoints(context));
});

// ShopDb.OnModelCreating adds the outbox tables
modelBuilder.AddInboxStateEntity();
modelBuilder.AddOutboxMessageEntity();
modelBuilder.AddOutboxStateEntity();

// In a handler: looks like a normal publish, but commits atomically with the order
db.Orders.Add(order);
await publishEndpoint.Publish(new OrderPlacedV1(order.Id, order.CustomerId, order.Total), ct);
await db.SaveChangesAsync(ct);
`,
      c`
// Housekeeping: processed rows are deleted after a week (kept for a while to help debugging)
public sealed class OutboxCleanup(IServiceScopeFactory scopes, TimeProvider clock) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<ShopDb>();
            var cutoff = clock.GetUtcNow().AddDays(-7);

            int deleted = await db.OutboxMessages
                .Where(m => m.ProcessedAt != null && m.ProcessedAt < cutoff)
                .ExecuteDeleteAsync(ct);          // one DELETE statement; batch it for very large tables
        }
    }
}
// Index (processed_at) so both the relay and the cleanup stay fast. Library outboxes clean up themselves.
`
    ]
  },

  'idempotent-consumer': {
    details: [
      "An idempotent operation produces the same result whether it runs once or several times. Message brokers deliver **at least once**: after a consumer crash, a lost acknowledgement, a timeout or a relay restart, the same message can arrive again. A consumer that awards loyalty points or charges a card must therefore recognise duplicates, or customers get double points and double charges.",
      "### The inbox",
      "The general solution is an **inbox** (processed messages) table. When handling a message, the consumer records the message id in the inbox **in the same database transaction** as the business change. If the id is already present, the message was handled before and is acknowledged without doing anything. Because the business change and the inbox row commit together, there is no window in which one exists without the other.",
      "### Natural idempotency",
      "Some operations are idempotent by nature. 'Set the order status to Paid' can be repeated safely; 'add 10 points to the balance' cannot. Designing operations to set state rather than increment it, or to record facts keyed by a business identifier (a ledger entry per payment id with a unique constraint), often removes the need for a separate inbox. HTTP APIs face the same problem when clients retry a POST after a timeout, and solve it with an `Idempotency-Key` header: the server stores the result per key and returns it again for a repeated request.",
      "### Concurrency and retention",
      "Two copies of a message can be processed at the same moment by different instances, both seeing 'not yet processed'. A **unique constraint** on the message id (per consumer) makes the second commit fail, and the consumer treats that failure as a duplicate. Inbox rows must be kept at least as long as duplicates can arrive: the broker's redelivery and retention window, plus replays from dead-letter queues, and then cleaned up."
    ],
    examples: [
      c`
public sealed class AwardLoyaltyPoints(LoyaltyDb db, TimeProvider clock) : IConsumer<OrderPaidV1>
{
    public async Task Consume(ConsumeContext<OrderPaidV1> context)
    {
        Guid messageId = context.MessageId ?? throw new InvalidOperationException("Message has no id");
        const string consumer = nameof(AwardLoyaltyPoints);

        if (await db.InboxMessages.AnyAsync(m => m.MessageId == messageId && m.Consumer == consumer, context.CancellationToken))
            return;                                                    // duplicate: already handled

        var account = await db.Accounts.SingleAsync(a => a.CustomerId == context.Message.CustomerId, context.CancellationToken);
        account.Award(points: (int)context.Message.Total, reason: $"Order {context.Message.OrderId}");

        db.InboxMessages.Add(new InboxMessage(messageId, consumer, clock.GetUtcNow()));
        await db.SaveChangesAsync(context.CancellationToken);          // points and inbox row commit together
    }
}
`,
      c`
// Naturally idempotent: setting state. Running it twice leaves the same result.
public void MarkPaid(string paymentReference, DateTimeOffset paidAt)
{
    if (Status == OrderStatus.Paid && PaymentReference == paymentReference) return;   // already applied
    Status = OrderStatus.Paid;
    PaymentReference = paymentReference;
    PaidAt = paidAt;
}

// Not idempotent: incrementing. Every duplicate adds another 10 EUR
//   UPDATE store_credit SET balance = balance + 10 WHERE customer_id = @id

// Made idempotent: record the fact once, keyed by its business identifier
//   INSERT INTO credit_ledger (payment_id, customer_id, amount) VALUES (@paymentId, @id, 10)
//   with UNIQUE (payment_id); the balance is SUM(amount) over the ledger
`,
      c`
// The client generates one key per logical operation and reuses it on every retry
app.MapPost("/api/payments", async ([FromHeader(Name = "Idempotency-Key")] string? key,
    CreatePaymentRequest request, PaymentsDb db, PaymentService payments, CancellationToken ct) =>
{
    if (string.IsNullOrWhiteSpace(key)) return Results.BadRequest("Send an Idempotency-Key header");

    var earlier = await db.IdempotencyKeys.FindAsync([key], ct);
    if (earlier is not null)
    {
        if (earlier.RequestHash != request.Hash())
            return Results.UnprocessableEntity("This Idempotency-Key was used for a different request");
        var existing = await db.Payments.FindAsync([earlier.PaymentId], ct);
        return Results.Created($"/api/payments/{existing!.Id}", existing);   // same response as the first time
    }

    var payment = await payments.CreateAsync(request, ct);
    db.IdempotencyKeys.Add(new IdempotencyKey(key, request.Hash(), payment.Id));
    await db.SaveChangesAsync(ct);     // primary key on the key: a concurrent duplicate fails here
    return Results.Created($"/api/payments/{payment.Id}", payment);
});
`,
      c`
// The constraint, not the AnyAsync check, is what makes concurrent duplicates safe
modelBuilder.Entity<InboxMessage>().HasKey(m => new { m.MessageId, m.Consumer });

try
{
    db.InboxMessages.Add(new InboxMessage(messageId, consumer, clock.GetUtcNow()));
    await db.SaveChangesAsync(ct);
}
catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
{
    // Another instance processed the same message at the same moment and committed first.
    // Our transaction rolled back, including the business change: acknowledge and move on.
    logger.LogInformation("Duplicate message {MessageId} ignored", messageId);
}
`,
      c`
// Keep inbox rows longer than duplicates can arrive:
//   broker redelivery and retention (Service Bus duplicate detection up to 7 days,
//   Kafka retention often 7 days), plus manual replays from the dead-letter queue
public sealed class InboxCleanup(IServiceScopeFactory scopes, TimeProvider clock) : BackgroundService
{
    private static readonly TimeSpan Retention = TimeSpan.FromDays(14);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<LoyaltyDb>();
            var cutoff = clock.GetUtcNow() - Retention;
            await db.InboxMessages.Where(m => m.ReceivedAt < cutoff).ExecuteDeleteAsync(ct);
        }
    }
}
`
    ]
  },

  'circuit-breaker': {
    details: [
      "A circuit breaker stops an application from repeatedly calling a dependency that is failing. Like an electrical breaker, it 'trips' after too many failures, and for a while every call fails immediately without touching the dependency, until it is time to test whether the dependency has recovered.",
      "### Why fail fast",
      "When a dependency is down or extremely slow, every call waits for a timeout while holding a thread, a socket and memory. Under load, requests pile up, thread pools and connection pools are exhausted, and the failure spreads to the caller's callers: a cascading failure. Meanwhile, the struggling dependency is hammered with traffic just when it needs room to recover. A breaker turns 30-second timeouts into millisecond failures that the caller can handle, and lets the dependency recover.",
      "### States",
      "**Closed** is normal operation: calls pass through and outcomes are measured. When failures exceed the threshold, the breaker moves to **Open**: calls are rejected immediately (Polly throws `BrokenCircuitException`) for a break duration. Then it moves to **Half-open** and lets a trial call through. Success closes the circuit; failure opens it again for another break period.",
      "### Tuning and fallbacks",
      "Trip on a **failure ratio** over a sampling window with a **minimum throughput**, not on a raw count of failures: five failures out of 10,000 calls is noise, five out of six is an outage, and a breaker should not trip at 3 a.m. because two of three requests failed. Pair the breaker with a **fallback** where one makes sense: cached data, a default response, or a degraded feature (bestsellers instead of personal recommendations), plus clear messages to users. In .NET, Polly v8 provides the breaker, and `Microsoft.Extensions.Http.Resilience` integrates it with `HttpClient`, including in the `AddStandardResilienceHandler()` pipeline."
    ],
    examples: [
      c`
// Without a breaker: the recommendation service is down, every product page waits for a timeout,
// request threads and sockets pile up, and the outage spreads to the shop itself.
// With a breaker: after the threshold, calls fail in microseconds and the page renders without picks.
builder.Services.AddHttpClient<RecommendationsClient>(c => c.BaseAddress = new Uri("http://recommendations"))
    .AddResilienceHandler("recommendations", pipeline =>
    {
        pipeline.AddCircuitBreaker(new HttpCircuitBreakerStrategyOptions
        {
            FailureRatio = 0.5,
            SamplingDuration = TimeSpan.FromSeconds(30),
            MinimumThroughput = 20,
            BreakDuration = TimeSpan.FromSeconds(15)       // gives the dependency room to recover
        });
        pipeline.AddTimeout(TimeSpan.FromSeconds(2));      // inside the breaker, so timeouts count as failures
    });
`,
      c`
builder.Services.AddHttpClient<RecommendationsClient>()
    .AddResilienceHandler("recommendations", (pipeline, context) =>
    {
        var logger = context.ServiceProvider.GetRequiredService<ILogger<RecommendationsClient>>();
        pipeline.AddCircuitBreaker(new HttpCircuitBreakerStrategyOptions
        {
            // Closed -> Open: too many failures; calls now throw BrokenCircuitException immediately
            OnOpened = args =>
            {
                logger.LogWarning("Recommendations circuit opened for {BreakDuration}", args.BreakDuration);
                return ValueTask.CompletedTask;
            },
            // Open -> Half-open: the break is over; the next call is a trial
            OnHalfOpened = _ =>
            {
                logger.LogInformation("Recommendations circuit half-open: sending a trial call");
                return ValueTask.CompletedTask;
            },
            // Half-open -> Closed: the trial succeeded (a failed trial goes back to Open)
            OnClosed = _ =>
            {
                logger.LogInformation("Recommendations circuit closed: traffic flows again");
                return ValueTask.CompletedTask;
            }
        });
    });
`,
      c`
new HttpCircuitBreakerStrategyOptions
{
    // Trip when at least half of the calls in the last 30 seconds failed...
    FailureRatio = 0.5,
    SamplingDuration = TimeSpan.FromSeconds(30),
    // ...but only once there were at least 20 calls in that window
    MinimumThroughput = 20,
    BreakDuration = TimeSpan.FromSeconds(15)
};

// Why not "open after 5 failures"?
//   Black Friday, 10,000 calls per 30 s: 5 failures (0.05%) would open the circuit and block healthy traffic
//   3 a.m., 3 calls per 30 s: 2 failures (67%) would also open it, on almost no evidence
// A ratio with a minimum throughput reacts to real outages at any traffic level.
`,
      c`
public sealed class RecommendationsClient(HttpClient http, HybridCache cache, CatalogReader catalog,
    ILogger<RecommendationsClient> logger)
{
    public async Task<IReadOnlyList<ProductCard>> ForCustomerAsync(string customerId, CancellationToken ct)
    {
        try
        {
            return await http.GetFromJsonAsync<List<ProductCard>>($"/recommendations/{customerId}", ct) ?? [];
        }
        catch (Exception ex) when (ex is BrokenCircuitException or TimeoutRejectedException or HttpRequestException)
        {
            // Fallback: a degraded but useful answer instead of an error page
            logger.LogWarning(ex, "Recommendations unavailable; showing bestsellers");
            return await cache.GetOrCreateAsync("bestsellers",
                async token => await catalog.BestsellersAsync(take: 8, token), cancellationToken: ct);
        }
    }
}
// The page shows "Popular right now" instead of "Picked for you", and nobody gets an error.
`,
      c`
// The standard handler includes a circuit breaker with sensible defaults
builder.Services.AddHttpClient<WarehouseClient>(c => c.BaseAddress = new Uri("https://warehouse.internal"))
    .AddStandardResilienceHandler(o =>
    {
        o.CircuitBreaker.FailureRatio = 0.2;
        o.CircuitBreaker.BreakDuration = TimeSpan.FromSeconds(30);
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(5);
    });
// Pipeline, outermost first: rate limiter, total timeout, retry, circuit breaker, attempt timeout

// Polly v8 directly, for non-HTTP dependencies such as an SMTP server or an SDK
ResiliencePipeline smtpPipeline = new ResiliencePipelineBuilder()
    .AddCircuitBreaker(new CircuitBreakerStrategyOptions
    {
        FailureRatio = 0.5,
        MinimumThroughput = 10,
        SamplingDuration = TimeSpan.FromMinutes(1),
        BreakDuration = TimeSpan.FromMinutes(1),
        ShouldHandle = new PredicateBuilder().Handle<SmtpException>().Handle<IOException>()
    })
    .Build();

await smtpPipeline.ExecuteAsync(async token => await smtp.SendMailAsync(message, token), ct);
`
    ]
  },

  'retry-backoff': {
    details: [
      "Many failures in distributed systems are transient: a dropped connection, a brief network partition, a server restarting during a deployment, a rate limit. Retrying after a short delay often succeeds. Retrying blindly, though, can turn a small incident into an outage, so retries need clear rules about what, when, how often and where.",
      "### What to retry",
      "Retry only errors that may succeed next time: network failures, timeouts, `408 Request Timeout`, `429 Too Many Requests` and `5xx` server errors. Never retry `400 Bad Request`, `401`, `403`, `404` or validation errors: the same request will fail the same way. Retry only **idempotent** operations (GET, PUT, DELETE, or anything safe to repeat), or make non-idempotent ones safe with an idempotency key sent unchanged on every attempt; otherwise a retried POST whose first attempt actually succeeded charges a customer twice.",
      "### Backoff, jitter and Retry-After",
      "Wait longer after each failure (**exponential backoff**: for example 200 ms, 400 ms, 800 ms) so a struggling service gets breathing room, and add **jitter**, a random spread, so thousands of clients that failed at the same moment do not retry at the same moment and knock the service over again. When a server sends a `Retry-After` header with a 429 or 503 response, it is telling you exactly when to come back: honour it.",
      "### Retry at one layer",
      "Retries multiply across layers. If the browser retries 3 times, the BFF retries each call 3 times, and the orders API retries the payment call 3 times, one user click can become 27 payment calls during an outage, a self-inflicted denial of service. Retry at a single layer, usually the outermost client that can make a sensible decision, and use timeouts and circuit breakers everywhere else. In .NET, Polly v8 and `Microsoft.Extensions.Http.Resilience` implement all of this, and `AddStandardResilienceHandler()` retries transient HTTP errors with exponential backoff and jitter by default."
    ],
    examples: [
      c`
builder.Services.AddHttpClient<CatalogClient>()
    .AddResilienceHandler("catalog", pipeline => pipeline.AddRetry(new HttpRetryStrategyOptions
    {
        MaxRetryAttempts = 3,
        // Transient only: network errors, timeouts, 408, 429 and 5xx
        ShouldHandle = new PredicateBuilder<HttpResponseMessage>()
            .Handle<HttpRequestException>()
            .Handle<TimeoutRejectedException>()
            .HandleResult(r => r.StatusCode is HttpStatusCode.RequestTimeout or HttpStatusCode.TooManyRequests
                               || (int)r.StatusCode >= 500)
    }));
// 400, 401, 403, 404 and 422 are returned immediately: the same request would fail the same way.
// (HttpRetryStrategyOptions already uses this transient-error predicate by default.)
`,
      c`
// Do not retry unsafe methods automatically: a POST that timed out may have succeeded
builder.Services.AddHttpClient<OrdersClient>()
    .AddStandardResilienceHandler(o => o.Retry.DisableForUnsafeHttpMethods());   // POST, PUT, PATCH, DELETE

// When a POST must be retried, make it idempotent: one key per operation, the same on every attempt
public async Task<CaptureResponse> CaptureAsync(Guid orderId, decimal amount, CancellationToken ct)
{
    string key = $"capture-{orderId}";            // stable across attempts and across process restarts

    using HttpResponseMessage response = await retryPipeline.ExecuteAsync(async token =>
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/v1/captures")
        {
            Content = JsonContent.Create(new { orderId, amount })
        };
        request.Headers.Add("Idempotency-Key", key);
        return await http.SendAsync(request, token);
    }, ct);

    response.EnsureSuccessStatusCode();
    return (await response.Content.ReadFromJsonAsync<CaptureResponse>(ct))!;
}
`,
      c`
new HttpRetryStrategyOptions
{
    MaxRetryAttempts = 3,
    BackoffType = DelayBackoffType.Exponential,
    Delay = TimeSpan.FromMilliseconds(200),     // about 200 ms, 400 ms, 800 ms...
    UseJitter = true,                           // ...each randomised, so clients do not retry in lockstep
    MaxDelay = TimeSpan.FromSeconds(5)
};

// Without jitter: the payment provider restarts, 5,000 checkouts fail at 12:00:00.000,
// all retry at 12:00:00.200, then at 12:00:00.600, in synchronised waves that keep it down.
// With jitter, the retries spread out and the provider recovers.
`,
      c`
// HttpRetryStrategyOptions honours Retry-After by default (ShouldRetryAfterHeader = true).
// With plain Polly, use a delay generator:
ResiliencePipeline<HttpResponseMessage> pipeline = new ResiliencePipelineBuilder<HttpResponseMessage>()
    .AddRetry(new RetryStrategyOptions<HttpResponseMessage>
    {
        MaxRetryAttempts = 4,
        BackoffType = DelayBackoffType.Exponential,
        UseJitter = true,
        ShouldHandle = args => ValueTask.FromResult(
            args.Outcome.Result?.StatusCode is HttpStatusCode.TooManyRequests or HttpStatusCode.ServiceUnavailable),
        DelayGenerator = args =>
        {
            var retryAfter = args.Outcome.Result?.Headers.RetryAfter;
            TimeSpan? wait = retryAfter?.Delta ?? (retryAfter?.Date - DateTimeOffset.UtcNow);
            return ValueTask.FromResult(wait);        // null falls back to exponential backoff
        }
    })
    .Build();
// 429 with "Retry-After: 30": wait 30 seconds, not 200 ms. The server knows best.
`,
      { lang: 'text', src: c`
Retries at every layer multiply during an outage:

  SPA (3 attempts) -> BFF (3 attempts per call) -> Orders API (3 attempts) -> Payments
  1 click = 3 x 3 x 3 = 27 calls to an already failing payment service

Retry at one layer:

  SPA            no automatic retry; shows "Try again"
  BFF            retries idempotent GETs to backend APIs (3 attempts, backoff and jitter)
  Orders API     timeout and circuit breaker on Payments, no retry; the capture is idempotent
                 via its Idempotency-Key, so a human-triggered retry is safe
` }
    ]
  },

  'bulkhead': {
    details: [
      "The bulkhead pattern is named after the watertight compartments of a ship's hull: if one compartment floods, the others keep the ship afloat. In software, a bulkhead isolates resources per dependency or workload, so a slow or failing part of the system can exhaust only its own share of threads, connections or capacity, not everything.",
      "### Limit concurrency per dependency",
      "The simplest bulkhead caps how many calls to one dependency can be in flight at once. If the PDF rendering service hangs, at most four requests wait on it; the rest of the application, including checkout, keeps its threads, sockets and memory. In .NET, a `SemaphoreSlim` or a `ConcurrencyLimiter` from `System.Threading.RateLimiting` provides the cap.",
      "### Separate resources for separate workloads",
      "Bulkheads also work at larger scales: separate HTTP connection pools for checkout and reporting traffic to the same payment API, separate database connection pools for the public site and back-office exports, separate queues and consumers for urgent and bulk messages, and even separate deployments of the same code for customer-facing and internal traffic. A heavy month-end report then cannot starve customers of connections.",
      "### When a compartment is full",
      "A full bulkhead should **fail fast** (return `503` with `Retry-After`, show a 'busy, try again' message, or use a fallback) or let a **small** number of requests wait in a bounded queue. An unbounded queue just moves the pile-up somewhere less visible. Polly v8 implements bulkhead isolation with its concurrency limiter strategy (`AddConcurrencyLimiter`), which throws `RateLimiterRejectedException` when the limit and queue are full, and ASP.NET Core's rate limiting middleware provides the same for incoming requests."
    ],
    examples: [
      c`
// At most 4 concurrent renders: if the PDF service hangs, only 4 requests are stuck waiting on it
public sealed class InvoicePdfService(IHttpClientFactory httpFactory)     // registered as a singleton
{
    private readonly SemaphoreSlim _slots = new(initialCount: 4, maxCount: 4);

    public async Task<byte[]> RenderAsync(Invoice invoice, CancellationToken ct)
    {
        if (!await _slots.WaitAsync(TimeSpan.FromSeconds(2), ct))
            throw new ServiceBusyException("Invoice rendering is busy. Try again in a minute.");
        try
        {
            var http = httpFactory.CreateClient("pdf-renderer");
            using var response = await http.PostAsJsonAsync("/render/invoice", invoice, ct);
            response.EnsureSuccessStatusCode();
            return await response.Content.ReadAsByteArrayAsync(ct);
        }
        finally
        {
            _slots.Release();
        }
    }
}
`,
      c`
// Separate connection pools to the same payment API: reporting cannot starve checkout
builder.Services.AddHttpClient("payments-checkout")
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { MaxConnectionsPerServer = 50 });
builder.Services.AddHttpClient("payments-reporting")
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { MaxConnectionsPerServer = 5 });

// Separate database pools: back-office exports use their own small pool
//   "ShopPublic":     "Host=db;Database=shop;Maximum Pool Size=100"
//   "ShopBackOffice": "Host=db;Database=shop;Maximum Pool Size=10;Application Name=backoffice"

// Separate queues and consumers: urgent work is never stuck behind bulk work
//   orders-checkout   20 concurrent consumers
//   orders-exports     2 concurrent consumers

// Separate deployments: the same image runs as api-public and api-backoffice, scaled independently
`,
      c`
// Incoming requests: at most 2 exports run at once, 5 may wait, everyone else gets 503 immediately
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status503ServiceUnavailable;
    o.OnRejected = (context, _) =>
    {
        context.HttpContext.Response.Headers.RetryAfter = "30";
        return ValueTask.CompletedTask;
    };
    o.AddConcurrencyLimiter("exports", limiter =>
    {
        limiter.PermitLimit = 2;
        limiter.QueueLimit = 5;                     // small and bounded: never an unbounded pile-up
        limiter.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
    });
});

app.UseRateLimiter();
app.MapPost("/api/reports/sales-export", (ExportRequest request, ExportService exports, CancellationToken ct) =>
    exports.RunAsync(request, ct)).RequireRateLimiting("exports");
`,
      c`
// Polly v8: the concurrency limiter is the bulkhead (package Polly.RateLimiting)
builder.Services.AddHttpClient<PdfRendererClient>()
    .AddResilienceHandler("pdf-renderer", pipeline =>
    {
        pipeline.AddConcurrencyLimiter(permitLimit: 4, queueLimit: 8);
        pipeline.AddTimeout(TimeSpan.FromSeconds(20));
    });

try
{
    return Results.File(await pdfClient.RenderAsync(invoice, ct), "application/pdf");
}
catch (RateLimiterRejectedException)
{
    // 4 renders in flight and 8 waiting: reject quickly instead of queueing without limit
    return Results.Problem("Invoice rendering is busy. Try again shortly.", statusCode: StatusCodes.Status503ServiceUnavailable);
}
`
    ]
  },

  'cache-aside': {
    details: [
      "Cache-aside (lazy loading) is the most common caching strategy. The application looks in the cache first; on a miss it loads the data from the source of truth, usually a database, stores it in the cache, and returns it. The cache sits beside the data store rather than in front of it, and the application code decides what to cache and for how long.",
      "### Lazy fill and expiry",
      "Only data that is actually requested ends up in the cache, so memory is spent on hot items rather than the whole catalog. Every entry needs an **expiry**: without one, a missed invalidation leaves stale data forever. Absolute expiration bounds how old data can be; sliding expiration alone can keep a popular item alive indefinitely, so combine it with an absolute limit.",
      "### Invalidation",
      "When data changes, update the database and then **delete** the cache key, so the next read reloads fresh data. Deleting is usually safer than writing the new value into the cache: with two concurrent writers, cache writes can land in a different order from the database writes and leave the older value cached. Tags (supported by `HybridCache` in .NET 9+) invalidate groups of related entries at once.",
      "### Stampedes and availability",
      "When a hot key expires, hundreds of concurrent requests can miss at the same moment and all query the database, a **cache stampede**. Protect against it with a per-key lock so one request loads while others wait, which `HybridCache` does automatically within a process. Finally, the cache is an optimisation, not a source of truth: if Redis is unavailable, the application should log the problem and fall back to the database, slower but still working, with short connection timeouts so a dead cache does not slow every request."
    ],
    examples: [
      c`
public sealed class ProductReader(IDistributedCache cache, ShopDb db)
{
    public async Task<ProductDto?> GetAsync(string sku, CancellationToken ct)
    {
        string key = $"product:{sku}";
        string? cached = await cache.GetStringAsync(key, ct);
        if (cached is not null)
            return JsonSerializer.Deserialize<ProductDto>(cached);              // hit

        var product = await db.Products.AsNoTracking()                          // miss: load from the source
            .Where(p => p.Sku == sku)
            .Select(p => new ProductDto(p.Sku, p.Title, p.Price, p.Stock > 0))
            .SingleOrDefaultAsync(ct);

        if (product is not null)                                                // fill lazily
            await cache.SetStringAsync(key, JsonSerializer.Serialize(product),
                new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10) }, ct);

        return product;
    }
}
// Only the products people actually view are cached, not the whole catalog of 80,000 SKUs.
`,
      c`
// No expiry: if one invalidation is ever missed, the wrong price is served until Redis restarts
await cache.SetStringAsync(key, json, ct);

// Sliding only: a popular product is read every minute, so the entry never expires, stale or not
await cache.SetStringAsync(key, json, new DistributedCacheEntryOptions
{
    SlidingExpiration = TimeSpan.FromMinutes(5)
}, ct);

// Both: evicted after 5 idle minutes, and never older than 1 hour however popular it is
await cache.SetStringAsync(key, json, new DistributedCacheEntryOptions
{
    SlidingExpiration = TimeSpan.FromMinutes(5),
    AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(1)
}, ct);
`,
      c`
public async Task ChangePriceAsync(string sku, decimal newPrice, CancellationToken ct)
{
    var product = await db.Products.SingleAsync(p => p.Sku == sku, ct);
    product.Price = newPrice;
    await db.SaveChangesAsync(ct);          // 1. the source of truth first

    await cache.RemoveAsync($"product:{sku}", ct);   // 2. then delete the key; the next read reloads it
}

// Why delete rather than SetStringAsync(newValue)? Two admins change the price at the same time:
//   A writes 18.90 to the DB, B writes 17.50 to the DB,
//   B writes 17.50 to the cache, A writes 18.90 to the cache   <- the cache now disagrees with the DB
// Deleting cannot store the wrong value; the next read loads whatever the database holds.
`,
      c`
// HybridCache (.NET 9+): concurrent misses for the same key run the factory ONCE per process
builder.Services.AddHybridCache(o => o.DefaultEntryOptions = new HybridCacheEntryOptions
{
    Expiration = TimeSpan.FromMinutes(10),           // the distributed (Redis) copy
    LocalCacheExpiration = TimeSpan.FromMinutes(1)   // the in-memory copy on each instance
});

public sealed class ProductReader(HybridCache cache, ShopDb db)
{
    public ValueTask<ProductDto?> GetAsync(string sku, CancellationToken ct) =>
        cache.GetOrCreateAsync($"product:{sku}",
            async token => await db.Products.AsNoTracking()
                .Where(p => p.Sku == sku)
                .Select(p => new ProductDto(p.Sku, p.Title, p.Price, p.Stock > 0))
                .SingleOrDefaultAsync(token),
            tags: ["products"],
            cancellationToken: ct);
}
// A sale starts, the key for the featured product expires, 800 requests arrive: one database query.
// After a bulk price import: await cache.RemoveByTagAsync("products");
`,
      c`
public async Task<ProductDto?> GetAsync(string sku, CancellationToken ct)
{
    string key = $"product:{sku}";
    try
    {
        string? cached = await cache.GetStringAsync(key, ct);
        if (cached is not null) return JsonSerializer.Deserialize<ProductDto>(cached);
    }
    catch (Exception ex) when (ex is RedisException or TimeoutException)
    {
        logger.LogWarning(ex, "Cache unavailable; reading {Sku} from the database", sku);   // slower, still working
    }

    return await LoadFromDatabaseAsync(sku, ct);
}

// Short timeouts, so a dead Redis does not add seconds to every request
builder.Services.AddStackExchangeRedisCache(o => o.ConfigurationOptions = new ConfigurationOptions
{
    EndPoints = { "redis:6379" },
    AbortOnConnectFail = false,
    ConnectTimeout = 2000,
    SyncTimeout = 500,
    AsyncTimeout = 500
});
`
    ]
  },

  'strangler-fig': {
    details: [
      "The Strangler Fig pattern, named by Martin Fowler after vines that gradually grow around a host tree until they replace it, migrates a legacy system incrementally. New functionality and rewritten features are built in a new system, a routing layer sends each request to whichever system owns that feature, and the legacy system shrinks until it can be switched off.",
      "### Why not a big-bang rewrite",
      "A full rewrite delivers nothing until the end, must chase a legacy system that keeps changing, and concentrates all risk in one cut-over weekend. Many rewrites are cancelled or late after years of work. With a strangler fig, each migrated feature reaches production on its own, risk is spread across many small releases, and the business sees value continuously.",
      "### The routing layer",
      "A facade in front of both systems, typically a reverse proxy such as YARP or an API gateway, decides per path or per feature which system answers. At first almost everything goes to the legacy system; over time, routes move to the new one. Feature flags and canary routing (send 5% of customers' checkout traffic to the new implementation) make each move gradual and reversible in seconds.",
      "### Data and the .NET Framework migration",
      "Shared data is the hardest part. Options include letting the new system read and write the legacy database at first, synchronising data between the two databases (with change data capture or events) during the transition, or moving ownership of each data set together with its feature. Each option trades simplicity against coupling, and the choice is often made per feature. Microsoft's official guidance for incremental migration from ASP.NET (.NET Framework) to ASP.NET Core uses exactly this pattern: a new ASP.NET Core app forwards unmigrated routes to the old app with YARP, and the System.Web adapters share session and authentication between them."
    ],
    examples: [
      { lang: 'text', src: c`
Big-bang rewrite                              Strangler fig
2025  start rewrite (legacy keeps changing)   2025 Q1  facade in front of legacy; nothing visible changes
2026  still rewriting, no value delivered     2025 Q2  product pages served by the new system
2027  cut-over weekend: everything at once,   2025 Q4  checkout migrated, behind a flag, 5% then 100%
      rollback means restoring the old system 2026 Q2  account pages, order history
      (often: cancelled, or years late)       2026 Q4  last routes moved; legacy switched off

Value ships with every migrated feature, and each step can be reversed on its own.
` },
      { name: 'appsettings.json', lang: 'json', src: c`
{
  "ReverseProxy": {
    "Routes": {
      "products-new": { "ClusterId": "new-shop", "Match": { "Path": "/products/{**rest}" } },
      "search-new":   { "ClusterId": "new-shop", "Match": { "Path": "/api/search/{**rest}" } },
      "everything-else": {
        "ClusterId": "legacy",
        "Order": 2147483647,
        "Match": { "Path": "/{**catch-all}" }
      }
    },
    "Clusters": {
      "new-shop": { "Destinations": { "a": { "Address": "http://shop-core:8080/" } } },
      "legacy":   { "Destinations": { "a": { "Address": "http://legacy-shop.internal/" } } }
    }
  }
}
` },
      { lang: 'text', src: c`
Who owns the customers table while both systems run?

Option 1  New system uses the legacy database directly
          simplest start; the new code inherits the old schema, and both must change together
Option 2  Each system has its own database, kept in sync
          change data capture (Debezium) or events copy changes both ways during the transition;
          more moving parts and conflict rules, but the new schema is free
Option 3  Move ownership with the feature
          when "account management" moves, the new system becomes the owner of customer data;
          legacy reads it through an API or a synchronised read-only copy

Teams often mix them: option 1 for reference data, option 3 for the core features being rebuilt.
` },
      c`
// The facade decides per request; flipping the flag sends checkout back to legacy within seconds
app.Use(async (context, next) =>
{
    var features = context.RequestServices.GetRequiredService<IFeatureManager>();
    bool useNewCheckout = await features.IsEnabledAsync("NewCheckout");   // targeting: a stable 5% of customers
    context.Request.Headers["X-Checkout-Backend"] = useNewCheckout ? "new" : "legacy";   // overwrite any client value
    await next(context);
});
app.UseRouting();                 // route matching runs after the header is set
app.MapReverseProxy();

// The YARP route for the new checkout only matches requests carrying the header:
//   "checkout-new": {
//     "ClusterId": "new-shop", "Order": 1,
//     "Match": { "Path": "/checkout/{**rest}",
//                "Headers": [ { "Name": "X-Checkout-Backend", "Values": [ "new" ], "Mode": "ExactHeader" } ] }
//   }
// Everyone else falls through to the legacy catch-all route.
`,
      c`
// Microsoft's incremental ASP.NET Framework -> ASP.NET Core migration: the new app is the facade
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSystemWebAdapters();       // shared session and auth with the old app (via remote app setup)
builder.Services.AddHttpForwarder();           // YARP's direct forwarder
builder.Services.AddControllersWithViews();

var app = builder.Build();
app.UseSystemWebAdapters();
app.MapDefaultControllerRoute();               // migrated controllers answer here...

app.MapForwarder("/{**catch-all}", app.Configuration["ProxyTo"]!)   // ...everything else goes to the old app
   .Add(static endpoint => ((RouteEndpointBuilder)endpoint).Order = int.MaxValue);
app.Run();
// Move controllers across one at a time; when nothing is forwarded any more, retire the old app.
`
    ]
  },

  'pub-sub': {
    details: [
      "Messaging decouples services in time and space: a producer sends a message to a broker and carries on, and consumers process it when they can, even if they were down when it was sent. Two basic shapes cover most needs: queues for distributing work, and publish/subscribe for broadcasting events.",
      "### Queues and topics",
      "A **queue** delivers each message to exactly one of its consumers: 'render invoice 1042 as a PDF' is work that should happen once. A **topic** (publish/subscribe) delivers a copy of each message to every subscription: when `OrderPlaced` is published, the email service, loyalty service and analytics pipeline each receive their own copy and process it independently. The publisher does not know or care who is listening, so new subscribers can be added without changing it.",
      "### Brokers",
      "The same ideas appear with different names. RabbitMQ routes messages through **exchanges** (fanout, topic, direct) to queues. Azure Service Bus has queues and **topics with subscriptions**. On AWS, Amazon SNS topics fan out to SQS queues. Kafka is a partitioned, replayable log where **consumer groups** read topics: each group gets every message, and within a group each partition is read by one consumer.",
      "### Competing consumers, ordering and failure",
      "Running several instances that read the same queue (or the same subscription or consumer group) spreads the work: the **competing consumers** pattern, which scales by adding instances. The price is ordering: messages processed in parallel finish in any order, so ordering is guaranteed only within a Kafka partition or a Service Bus session (for example, all messages for one order id). Messages that keep failing are moved after a number of attempts to a **dead-letter queue**, where they can be inspected, fixed and replayed instead of blocking the queue. And because brokers deliver at least once, every consumer must be idempotent."
    ],
    examples: [
      c`
// Queue: one message, one consumer. Rendering a PDF is work that must happen exactly once.
var endpoint = await bus.GetSendEndpoint(new Uri("queue:render-invoice-pdf"));
await endpoint.Send(new RenderInvoicePdf(invoiceId), ct);

// Topic: one message, every subscriber. Email, loyalty and analytics each receive a copy.
await bus.Publish(new OrderPlacedV1(order.Id, order.CustomerId, order.Total, order.PlacedAt), ct);

public sealed class SendConfirmationEmail(IEmailSender email) : IConsumer<OrderPlacedV1> { /* ... */ }
public sealed class AwardLoyaltyPoints(LoyaltyDb db) : IConsumer<OrderPlacedV1> { /* ... */ }
public sealed class TrackRevenue(IAnalytics analytics) : IConsumer<OrderPlacedV1> { /* ... */ }
// Adding a fourth subscriber (fraud scoring) needs no change in the ordering service.
`,
      { lang: 'text', src: c`
                     Work queue (one consumer)        Fan-out (every subscriber)
RabbitMQ             a queue                          an exchange (fanout or topic) bound to one
                                                      queue per subscriber
Azure Service Bus    a queue                          a topic with one subscription per subscriber
AWS                  an SQS queue                     an SNS topic delivering to one SQS queue per subscriber
Kafka                one consumer group reading       one consumer group per subscriber; every group
                     a topic                          reads every message; the log is retained and replayable

In .NET, MassTransit, NServiceBus, Wolverine and Brighter hide most of these differences.
` },
      c`
// Azure Service Bus sessions: messages for the same order are processed in order, one at a time;
// different orders are processed in parallel by competing consumers
await sender.SendMessageAsync(new ServiceBusMessage(BinaryData.FromObjectAsJson(orderEvent))
{
    SessionId = orderEvent.OrderId.ToString(),       // the ordering key
    MessageId = orderEvent.EventId.ToString()
}, ct);

ServiceBusSessionProcessor processor = client.CreateSessionProcessor("order-events", "fulfilment",
    new ServiceBusSessionProcessorOptions { MaxConcurrentSessions = 16 });

processor.ProcessMessageAsync += async args =>
{
    var e = args.Message.Body.ToObjectFromJson<OrderEvent>()!;
    await fulfilment.ApplyAsync(e, args.CancellationToken);     // Placed, then Paid, then Cancelled: in order
};
processor.ProcessErrorAsync += args => { logger.LogError(args.Exception, "Service Bus error"); return Task.CompletedTask; };
await processor.StartProcessingAsync(ct);
// Kafka equivalent: use the order id as the message key, so one order always lands in one partition.
`,
      c`
processor.ProcessMessageAsync += async args =>
{
    InvoiceRequested request;
    try
    {
        request = args.Message.Body.ToObjectFromJson<InvoiceRequested>()!;
    }
    catch (JsonException ex)
    {
        // Retrying will never fix a malformed message: dead-letter it now, with a reason
        await args.DeadLetterMessageAsync(args.Message, "InvalidPayload", ex.Message, args.CancellationToken);
        return;
    }
    await invoices.CreateAsync(request, args.CancellationToken);
    // Exceptions thrown here are retried; after MaxDeliveryCount (10 by default) Service Bus
    // moves the message to the dead-letter queue automatically.
};

// Later: inspect the dead-letter queue, fix the cause, and resubmit
ServiceBusReceiver deadLetters = client.CreateReceiver("invoice-requests",
    new ServiceBusReceiverOptions { SubQueue = SubQueue.DeadLetter });
`,
      c`
// At-least-once: this consumer may see the same OrderPaidV1 twice, so it checks before acting
public sealed class CreateShipmentOnOrderPaid(FulfilmentDb db) : IConsumer<OrderPaidV1>
{
    public async Task Consume(ConsumeContext<OrderPaidV1> context)
    {
        var m = context.Message;
        if (await db.Shipments.AnyAsync(s => s.OrderId == m.OrderId, context.CancellationToken))
            return;                                    // duplicate delivery: the shipment already exists

        db.Shipments.Add(Shipment.Pending(m.OrderId, m.ShippingAddress, m.Lines));
        await db.SaveChangesAsync(context.CancellationToken);   // plus a unique index on OrderId for races
    }
}
`
    ]
  },

  'service-discovery': {
    details: [
      "In a distributed system, service instances come and go: containers are rescheduled, autoscaling adds and removes replicas, deployments replace pods. Service discovery lets a client find a healthy instance of a service by a logical name instead of a hard-coded IP address and port.",
      "### Platform discovery in Kubernetes",
      "In Kubernetes, a **Service** gives a stable virtual IP and DNS name (`orders`, or `orders.shop.svc.cluster.local` in full) in front of a changing set of pods selected by labels. Clients call `http://orders`, and the cluster balances connections across the pods that are ready. Most applications on Kubernetes need nothing more.",
      "### Client-side discovery in .NET",
      "`Microsoft.Extensions.ServiceDiscovery` lets `HttpClient` (and YARP) use logical URIs such as `https+http://catalog`, meaning 'the catalog service, preferring HTTPS'. The names are resolved at run time by providers: configuration (the `Services` section), DNS, or DNS SRV records, with extensibility for others. The same client code then works on a developer laptop, in Docker Compose and in Kubernetes.",
      "### Aspire and health",
      "**Aspire** wires discovery automatically: in the AppHost, `WithReference(catalog)` injects the catalog's endpoints into the web project's configuration, where service discovery reads them, so local development needs no hand-maintained URLs. Discovery is only half the job: traffic should reach only instances that can serve it. Health checks feed that decision, with Kubernetes readiness probes removing failing pods from a Service's endpoints and liveness probes restarting stuck ones."
    ],
    examples: [
      { lang: 'yaml', src: c`
# A stable name in front of changing pods
apiVersion: v1
kind: Service
metadata:
  name: orders
  namespace: shop
spec:
  selector:
    app: orders            # every ready pod with this label receives traffic
  ports:
    - port: 80
      targetPort: 8080

# Clients in the same namespace call http://orders
# (from other namespaces: http://orders.shop.svc.cluster.local)
` },
      c`
// Package Microsoft.Extensions.ServiceDiscovery
builder.Services.AddServiceDiscovery();
builder.Services.ConfigureHttpClientDefaults(http =>
{
    http.AddServiceDiscovery();                 // every HttpClient resolves logical names
    http.AddStandardResilienceHandler();
});

// "https+http://catalog": the catalog service, HTTPS preferred, HTTP allowed
builder.Services.AddHttpClient<CatalogClient>(c => c.BaseAddress = new Uri("https+http://catalog"));

// Resolved from configuration by default...
//   "Services": {
//     "catalog": {
//       "https": [ "https://10.0.4.21:8443", "https://10.0.4.22:8443" ],
//       "http":  [ "http://10.0.4.21:8080" ]
//     }
//   }
// ...or from DNS SRV records:
//   builder.Services.AddServiceDiscoveryCore().AddDnsSrvServiceEndpointProvider();
`,
      c`
// Aspire AppHost: references wire up discovery, no URLs to maintain
var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddPostgres("postgres").AddDatabase("catalogdb");
var catalog = builder.AddProject<Projects.Shop_Catalog>("catalog")
    .WithReference(postgres)
    .WaitFor(postgres);

builder.AddProject<Projects.Shop_Web>("web")
    .WithReference(catalog);       // injects services__catalog__https__0=https://localhost:7231 (and http)

builder.Build().Run();

// In Shop.Web, the same code works locally and when deployed:
//   builder.Services.AddHttpClient<CatalogClient>(c => c.BaseAddress = new Uri("https+http://catalog"));
`,
      c`
builder.Services.AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddNpgSql(builder.Configuration.GetConnectionString("Orders")!, tags: ["ready"]);   // AspNetCore.HealthChecks.NpgSql

var app = builder.Build();
app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = c => c.Tags.Contains("live") });
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") });

// Kubernetes deployment:
//   readinessProbe: { httpGet: { path: /health/ready, port: 8080 }, periodSeconds: 5 }
//     failing pods are removed from the Service, so discovery stops sending them traffic
//   livenessProbe:  { httpGet: { path: /health/live, port: 8080 }, periodSeconds: 10 }
//     a stuck process is restarted; keep it free of dependency checks, or a database
//     outage restarts every pod
`
    ]
  },

  'sidecar': {
    details: [
      "The sidecar pattern deploys a helper process next to each instance of an application, in the same pod or host, sharing its network and lifecycle. The sidecar provides infrastructure capabilities, such as network security, retries, telemetry, configuration or messaging, so the application does not have to implement them itself.",
      "### Language-agnostic capabilities",
      "Because the application talks to its sidecar over local HTTP or gRPC, or the sidecar transparently intercepts network traffic, every service gets the same capability regardless of its language or framework: a .NET API, a Python model server and a Node.js frontend all get mutual TLS, retries and metrics configured the same way, without three libraries to keep consistent.",
      "### Service meshes and Dapr",
      "**Service meshes** such as Istio and Linkerd place a proxy beside every pod that intercepts traffic, adding mutual TLS between services, retries and timeouts, traffic splitting for canary releases, and uniform telemetry, all configured declaratively. **Dapr** (Distributed Application Runtime, a CNCF project) runs as a sidecar exposing building blocks over HTTP or gRPC: service invocation, state management, publish/subscribe, input and output bindings, workflows, actors and secrets. Applications use a portable API, and the concrete Redis, Kafka, Azure Service Bus or PostgreSQL component is chosen in configuration. A .NET SDK (`Dapr.Client`, `Dapr.AspNetCore`) wraps the API.",
      "### Costs",
      "Every pod runs an extra process that uses CPU and memory, which adds up across hundreds of pods. Each call gains an extra local hop, adding a little latency. And there are more moving parts to upgrade, configure, monitor and debug: when a request fails, the cause may be in the application, its sidecar, or the control plane. Istio's ambient mode and similar sidecar-less designs exist precisely to reduce this overhead. Adopt sidecars when the consistency they bring across many services outweighs these costs."
    ],
    examples: [
      { lang: 'text', src: c`
  +--------------------------+  +--------------------------+  +--------------------------+
  |  pod: orders (.NET)      |  |  pod: recommender (Py)   |  |  pod: storefront (Node)  |
  |  app  <-localhost->  sidecar |  app  <-localhost->  sidecar |  app  <-localhost->  sidecar
  +--------------------------+  +--------------------------+  +--------------------------+

Each sidecar provides the same mTLS, retries, metrics and pub/sub, configured once,
with no library to write or keep in sync in three languages.
` },
      { lang: 'yaml', src: c`
# Istio: retries, timeouts and a canary split, without touching application code
apiVersion: networking.istio.io/v1
kind: VirtualService
metadata:
  name: catalog
spec:
  hosts: [catalog]
  http:
    - route:
        - destination: { host: catalog, subset: v1 }
          weight: 90
        - destination: { host: catalog, subset: v2 }    # subsets are defined in a DestinationRule
          weight: 10
      timeout: 6s
      retries:
        attempts: 3
        perTryTimeout: 2s
        retryOn: 5xx,connect-failure
# Mutual TLS between services is enabled mesh-wide with a PeerAuthentication policy.
# If the mesh retries, do not also retry in the application: retries multiply.
` },
      c`
// Dapr building blocks through the sidecar (packages Dapr.Client and Dapr.AspNetCore)
builder.Services.AddDaprClient();
var app = builder.Build();

// Publish/subscribe: "pubsub" is a component name; Redis, Kafka or Service Bus is chosen in YAML
app.MapPost("/api/orders", async (PlaceOrderRequest request, DaprClient dapr, CancellationToken ct) =>
{
    var placed = new OrderPlacedV1(Guid.CreateVersion7(), request.CustomerId, request.Total);
    await dapr.PublishEventAsync("pubsub", "order-placed", placed, ct);
    return Results.Accepted();
});

// State management: a key/value store behind the same portable API
app.MapPut("/api/carts/{customerId}", async (string customerId, Cart cart, DaprClient dapr, CancellationToken ct) =>
    await dapr.SaveStateAsync("statestore", $"cart-{customerId}", cart, cancellationToken: ct));

// Subscribing: the sidecar delivers messages from the topic to this endpoint
app.UseCloudEvents();
app.MapSubscribeHandler();
app.MapPost("/events/order-placed", (OrderPlacedV1 placed, ILogger<Program> logger) =>
{
    logger.LogInformation("Order {OrderId} placed", placed.OrderId);
    return Results.Ok();
}).WithTopic("pubsub", "order-placed");
`,
      { lang: 'text', src: c`
Cost                What it means in practice
Resources           an extra process in every pod: CPU and memory reserved for each sidecar,
                    multiplied by every replica of every service
Latency             each call passes through local proxies on both ends: usually small,
                    but it adds up across long call chains
Operations          sidecar and control-plane upgrades, injection settings, certificates, and
                    one more place to look when a request fails
Startup ordering    the app may start before its sidecar is ready (Kubernetes native sidecar
                    containers and Dapr's health endpoint help)

Sidecar-less options reduce the overhead: Istio ambient mode, or plain libraries
(Polly, OpenTelemetry) when every service is .NET anyway.
` }
    ]
  },

  'cap-consistency': {
    details: [
      "The CAP theorem, formulated by Eric Brewer and proved by Gilbert and Lynch, says that a distributed data store cannot guarantee all three of **consistency** (every read sees the latest write), **availability** (every request to a working node gets a response) and **partition tolerance** (the system keeps working when the network between nodes fails) at the same time.",
      "### The real choice",
      "Network partitions are not optional in a distributed system: links fail, switches reboot, cloud regions lose connectivity. So the practical question is what the system does **during** a partition: refuse or delay some requests to stay consistent (CP), or keep answering with possibly stale or conflicting data and reconcile later (AP). The right answer differs per operation: reserving the last unit of stock favours consistency, while adding an item to a shopping cart favours availability.",
      "### PACELC",
      "Daniel Abadi's PACELC extends CAP to the normal case: if there is a **P**artition, choose **A** or **C**; **E**lse, choose between **L**atency and **C**onsistency. Even without failures, waiting for replicas in other regions to confirm a write makes every request slower. Azure Cosmos DB makes this explicit with five consistency levels, from Strong to Eventual, each trading latency, throughput and availability against freshness.",
      "### Living with eventual consistency",
      "In an eventually consistent system, replicas and read models converge after a delay. Design for it: user interfaces that show 'processing' states or optimistically display the user's own changes, idempotent handlers, version numbers to ignore out-of-order or duplicate updates, explicit conflict resolution rules, and **read-your-writes** consistency where it matters (users should see the order they just placed). A practical rule: keep strong consistency inside an aggregate or a service, with local transactions, and accept eventual consistency between them, coordinated by events."
    ],
    examples: [
      { name: 'Example', lang: 'text', src: c`
Two regions, West and North, lose their connection for five minutes (a partition).

Stock reservation (choose consistency, CP)
  Only one unit of a limited roast is left. If both regions accepted orders, both would sell it.
  -> North rejects or delays reservations until it can confirm with West, the owner of the stock record.

Shopping cart (choose availability, AP)
  Refusing "add to cart" for five minutes loses sales; a conflict is easy to fix.
  -> Both regions accept changes; when the link returns, the carts are merged.

The choice is made per operation, not once for the whole system.
` },
      c`
// Azure Cosmos DB: PACELC as a setting. The account default sets the strongest level;
// a client may relax it to get lower latency (package Microsoft.Azure.Cosmos)
var client = new CosmosClient(connectionString, new CosmosClientOptions
{
    ConsistencyLevel = ConsistencyLevel.Session,          // read-your-writes within a session
    ApplicationPreferredRegions = ["West Europe", "North Europe"]
});

// Strong              reads always see the latest write; writes wait for replicas (slowest)
// Bounded staleness   reads lag by at most K versions or T seconds
// Session             each client sees its own writes in order (the default, and the most common)
// Consistent prefix   reads never see writes out of order, but may lag
// Eventual            fastest and cheapest; reads may be stale and out of order
`,
      c`
// The order history is a read model that lags the write side by a moment.
// Return what the client needs immediately, and make the "in progress" state explicit.
app.MapPost("/api/returns", async (RequestReturnCommand command, RequestReturnHandler handler, CancellationToken ct) =>
{
    Guid returnId = await handler.HandleAsync(command, ct);
    return Results.Accepted($"/api/returns/{returnId}", new { returnId, status = "Received" });
});

// UI: show the new return straight away from the response ("Return requested, we'll email a label"),
// instead of reloading a list that may not include it yet. The list catches up within seconds;
// the status endpoint can be polled, or the update pushed with SignalR.
`,
      c`
// Versioning: ignore updates that are older than what the read model already has
public async Task HandleAsync(ProductPriceChanged e, CancellationToken ct)
{
    var row = await reporting.ProductPrices.FindAsync([e.Sku], ct);
    if (row is null)
        reporting.ProductPrices.Add(new ProductPriceRow(e.Sku, e.NewPrice, e.Version));
    else if (e.Version > row.Version)          // duplicates and late, out-of-order events are ignored
        (row.Price, row.Version) = (e.NewPrice, e.Version);
    await reporting.SaveChangesAsync(ct);
}

// Read-your-writes where it matters: for a few seconds after a customer changes something,
// read their data from the primary instead of a lagging replica
ShopDb db = session.LastWriteAt > clock.GetUtcNow().AddSeconds(-5) ? primaryDb : replicaDb;
`,
      c`
// Strong consistency INSIDE the aggregate: order, lines and totals change in one local transaction
order.AddLine("BEANS-1KG", quantity: 2, unitPrice: 18.90m);
order.Place(clock.GetUtcNow());                  // raises OrderPlaced
await db.SaveChangesAsync(ct);                   // atomic: the order is never half-placed

// Eventual consistency BETWEEN services: they react to the event in their own transactions
//   Inventory   reserves stock         (milliseconds later)
//   Loyalty     awards points          (seconds later; shown as "pending" until then)
//   Analytics   updates daily revenue  (within a minute)
// No distributed transaction spans them; the outbox and idempotent consumers make it reliable.
`
    ]
  }
});
