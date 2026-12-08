DN.track({
  id: 'libraries',
  title: 'Popular Libraries',
  ns: 'Libraries',
  stage: 'Ecosystem',
  blurb: 'The NuGet packages most .NET teams reach for: logging, JSON, mediators, mapping, validation, resilience, messaging, jobs, HTTP clients, results, proxies, identity and AI. Licences changed for several in 2025, so each topic notes the current terms.',
  topics: [
    {
      id: 'serilog',
      title: 'Serilog',
      level: 1,
      tags: ['logging', 'structured logging', 'sinks'],
      summary: 'Serilog is the most popular structured logging library. It plugs into `ILogger`, enriches events with context, and writes to many sinks (console, files, Seq, Elasticsearch, OpenTelemetry).',
      points: [
        'Configure from `appsettings.json` with `ReadFrom.Configuration` so levels and sinks change without redeploying.',
        'Use a bootstrap logger to capture startup failures before the host is built.',
        '`UseSerilogRequestLogging()` writes one tidy event per HTTP request instead of several noisy framework logs.',
        'Enrichers add properties to every event: machine name, environment, correlation ID, user.',
        'Keep using `ILogger<T>` in your code; Serilog stays an infrastructure detail.'
      ],
      code: [{ name: 'Program.cs', src: c`
Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .CreateBootstrapLogger();                       // logs startup errors

try
{
    var builder = WebApplication.CreateBuilder(args);
    builder.Services.AddSerilog((services, lc) => lc
        .ReadFrom.Configuration(builder.Configuration)
        .ReadFrom.Services(services)
        .Enrich.FromLogContext()
        .Enrich.WithProperty("App", "shop-api")
        .WriteTo.Console(new RenderedCompactJsonFormatter())
        .WriteTo.Seq("http://localhost:5341"));

    var app = builder.Build();
    app.UseSerilogRequestLogging();
    app.Run();
}
catch (Exception ex)
{
    Log.Fatal(ex, "Host terminated unexpectedly");
}
finally
{
    Log.CloseAndFlush();
}
` }, { name: 'appsettings.json', lang: 'json', src: c`
{
  "Serilog": {
    "MinimumLevel": {
      "Default": "Information",
      "Override": { "Microsoft.AspNetCore": "Warning", "Microsoft.EntityFrameworkCore": "Warning" }
    }
  }
}
` }],
      qa: [['Why use a bootstrap logger with Serilog?', 'It captures and writes errors that happen while the host is starting, before the fully configured logger from DI and configuration exists.']],
      related: ['logging', 'opentelemetry']
    },
    {
      id: 'system-text-json',
      title: 'System.Text.Json',
      level: 2,
      tags: ['json', 'serialization', 'source generation'],
      summary: 'System.Text.Json is the built-in, high-performance JSON library. It is strict by default, supports source generation for speed and AOT, and handles polymorphism with attributes.',
      points: [
        '`JsonSerializerOptions.Web` (or `JsonSerializerDefaults.Web`) gives camelCase names and case-insensitive reading, as ASP.NET Core uses.',
        'Reuse one options instance; creating options per call throws away cached metadata and is slow.',
        '`[JsonSerializable]` contexts generate serializers at compile time: faster startup, required for Native AOT.',
        'Polymorphism: `[JsonPolymorphic]` with `[JsonDerivedType(typeof(Card), "card")]` writes a type discriminator.',
        '`JsonNode` and `JsonDocument` handle JSON without a matching class. Newtonsoft.Json is still fine for legacy needs, but new code should prefer System.Text.Json.'
      ],
      code: [{ src: c`
var options = new JsonSerializerOptions(JsonSerializerDefaults.Web)
{
    WriteIndented = true,
    Converters = { new JsonStringEnumConverter<PaymentStatus>() },
    RespectNullableAnnotations = true            // .NET 9: null for non-nullable properties throws
};

string json = JsonSerializer.Serialize(new Payment(new Card("4242"), PaymentStatus.Paid), options);
var back = JsonSerializer.Deserialize<Payment>(json, options);

public record Payment(PaymentMethod Method, PaymentStatus Status);

[JsonPolymorphic(TypeDiscriminatorPropertyName = "kind")]
[JsonDerivedType(typeof(Card), "card")]
[JsonDerivedType(typeof(BankTransfer), "bank")]
public abstract record PaymentMethod;
public record Card([property: JsonPropertyName("last4")] string Last4) : PaymentMethod;
public record BankTransfer(string Iban) : PaymentMethod;
public enum PaymentStatus { Pending, Paid }

// Source generation
[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(Payment))]
internal partial class PaymentJson : JsonSerializerContext;

var fast = JsonSerializer.Serialize(payment, PaymentJson.Default.Payment);
` }],
      warn: 'Creating `new JsonSerializerOptions()` inside a method called per request is a known performance trap. Store options in a static field or use the ones from DI.',
      qa: [['Why should JsonSerializerOptions instances be reused?', 'Each options instance caches type metadata and converters; creating new options repeatedly rebuilds that cache and causes slowdowns and allocations.']],
      related: ['source-generators', 'native-aot-trimming']
    },
    {
      id: 'mediatr',
      title: 'MediatR and the mediator pattern',
      level: 2,
      tags: ['mediatr', 'cqrs', 'pipeline behaviors'],
      summary: 'MediatR dispatches requests (commands and queries) to a single handler and notifications to many, with pipeline behaviors for cross-cutting concerns. Since version 13 (2025) it requires a commercial license for most business use.',
      points: [
        '`IRequest<TResponse>` + `IRequestHandler<,>`: one handler per request. `INotification`: zero or more handlers.',
        '`IPipelineBehavior<,>` wraps every request: logging, validation, transactions, caching.',
        'Free alternatives: the source-generated **Mediator** library (martinothamar), **Wolverine**, or plain handler interfaces resolved from DI.',
        'A mediator adds indirection. For small apps, injecting a handler or service directly is often clearer.',
        'Keep handlers thin and the domain logic in the domain model.'
      ],
      code: [{ src: c`
public sealed record PlaceOrder(string CustomerId, List<LineDto> Lines) : IRequest<Guid>;

public sealed class PlaceOrderHandler(ShopDb db) : IRequestHandler<PlaceOrder, Guid>
{
    public async Task<Guid> Handle(PlaceOrder cmd, CancellationToken ct)
    {
        var order = Order.Create(cmd.CustomerId, cmd.Lines.Select(l => (l.Sku, l.Qty, l.Price)));
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        return order.Id;
    }
}

public sealed class ValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken ct)
    {
        var failures = (await Task.WhenAll(validators.Select(v => v.ValidateAsync(request, ct))))
            .SelectMany(r => r.Errors).ToList();
        if (failures.Count > 0) throw new ValidationException(failures);
        return await next();
    }
}

builder.Services.AddMediatR(cfg =>
{
    cfg.LicenseKey = builder.Configuration["MediatR:LicenseKey"];
    cfg.RegisterServicesFromAssemblyContaining<PlaceOrderHandler>();
    cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
});

app.MapPost("/orders", async (PlaceOrder cmd, ISender sender, CancellationToken ct) =>
    Results.Created($"/orders/{await sender.Send(cmd, ct)}", null));
` }],
      qa: [['What is a MediatR pipeline behavior?', 'A wrapper around every request handler (like middleware) for cross-cutting concerns such as validation, logging or transactions; it calls next() to continue to the handler.']],
      related: ['mediator', 'cqrs', 'pipeline-pattern', 'vertical-slice-architecture']
    },
    {
      id: 'object-mapping',
      title: 'Object mapping',
      level: 2,
      tags: ['automapper', 'mapperly', 'mapster', 'dto'],
      summary: 'Mappers copy data between domain objects and DTOs. Options range from hand-written mapping methods to source-generated mappers (Mapperly) and reflection-based libraries (AutoMapper, Mapster).',
      points: [
        '**Manual mapping**: explicit, debuggable, refactor-safe; often the best choice.',
        '**Mapperly**: source generator, writes the mapping code at compile time; fast, AOT-safe, free.',
        '**Mapster**: fast, convention-based, free; supports projection to `IQueryable`.',
        '**AutoMapper**: convention-based and widely used; version 15+ (2025) requires a commercial license for most business use.',
        'Mapping hides logic; keep business rules out of mapping profiles.'
      ],
      code: [{ name: 'Manual.cs', src: c`
public static class OrderMappings
{
    public static OrderDto ToDto(this Order o) =>
        new(o.Id, o.CustomerId, o.Lines.Select(l => new LineDto(l.Sku, l.Quantity, l.UnitPrice)).ToList(), o.Total);
}
` }, { name: 'Mapperly.cs', src: c`
[Mapper]
public partial class OrderMapper
{
    public partial OrderDto ToDto(Order order);                      // generated at compile time
    public partial IQueryable<OrderDto> Project(IQueryable<Order> q); // EF Core projection

    [MapProperty(nameof(Line.UnitPrice), nameof(LineDto.Price))]
    private partial LineDto ToDto(Line line);
}
` }],
      qa: [['What is the main advantage of a source-generated mapper such as Mapperly?', 'The mapping code is generated at compile time, so mistakes surface as build errors or warnings, it runs as fast as hand-written code, and it works with Native AOT.']],
      related: ['dto-data-mapper', 'source-generators', 'adapter']
    },
    {
      id: 'fluentvalidation',
      title: 'FluentValidation',
      level: 1,
      tags: ['validation', 'rules'],
      summary: 'FluentValidation defines validation rules in dedicated classes with a fluent API, keeping models clean and rules easy to test.',
      points: [
        'Inherit `AbstractValidator<T>` and declare rules with `RuleFor`.',
        'Supports conditional rules (`When`), collections (`RuleForEach`), async rules (`MustAsync`) and child validators.',
        'Register with `AddValidatorsFromAssemblyContaining<T>()` and call `ValidateAsync` explicitly, in an endpoint filter or a pipeline behavior.',
        'Automatic MVC integration is no longer recommended by the maintainers; validate explicitly.',
        'Validation checks input shape; business invariants still belong in the domain model.'
      ],
      code: [{ src: c`
public sealed class CreateOrderValidator : AbstractValidator<CreateOrder>
{
    public CreateOrderValidator(IProductCatalog catalog)
    {
        RuleFor(x => x.CustomerEmail).NotEmpty().EmailAddress();
        RuleFor(x => x.Lines).NotEmpty().WithMessage("An order needs at least one line.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(l => l.Quantity).InclusiveBetween(1, 100);
            line.RuleFor(l => l.Sku).MustAsync((sku, ct) => catalog.ExistsAsync(sku, ct))
                .WithMessage(l => $"Unknown product {l.Sku}.");
        });
        RuleFor(x => x.CouponCode).Length(6).When(x => x.CouponCode is not null);
    }
}

builder.Services.AddValidatorsFromAssemblyContaining<CreateOrderValidator>();

app.MapPost("/orders", async (CreateOrder cmd, IValidator<CreateOrder> validator, IOrderService svc, CancellationToken ct) =>
{
    var result = await validator.ValidateAsync(cmd, ct);
    if (!result.IsValid) return Results.ValidationProblem(result.ToDictionary());
    return Results.Ok(await svc.CreateAsync(cmd, ct));
});
` }],
      qa: [['Should FluentValidation enforce domain invariants like "an order cannot be shipped before payment"?', 'No. It validates incoming data shape and simple rules; invariants about state transitions belong inside the domain model so they hold no matter how it is called.']],
      related: ['filters', 'mediatr', 'ddd-aggregates']
    },
    {
      id: 'polly-resilience',
      title: 'Polly and Microsoft.Extensions.Resilience',
      level: 2,
      tags: ['polly', 'retry', 'circuit breaker', 'resilience'],
      summary: 'Polly v8 builds **resilience pipelines** from strategies: retry, circuit breaker, timeout, rate limiter, hedging and fallback. Microsoft.Extensions.Resilience and Http.Resilience integrate it with DI and HttpClient.',
      points: [
        'Retry with exponential backoff and jitter for transient faults; never retry non-idempotent operations blindly.',
        'Circuit breaker stops calling a failing dependency for a while, giving it time to recover.',
        'Timeouts bound how long you wait; combine an overall timeout with a per-attempt timeout.',
        '**Hedging** sends a second request if the first is slow and takes whichever answers first.',
        '`AddStandardResilienceHandler()` is a sensible default for HttpClient; tune it rather than hand-building pipelines everywhere.'
      ],
      code: [{ src: c`
builder.Services.AddResiliencePipeline("inventory", pipeline => pipeline
    .AddRetry(new RetryStrategyOptions
    {
        MaxRetryAttempts = 3,
        BackoffType = DelayBackoffType.Exponential,
        UseJitter = true,
        Delay = TimeSpan.FromMilliseconds(200),
        ShouldHandle = new PredicateBuilder().Handle<TimeoutRejectedException>().Handle<HttpRequestException>()
    })
    .AddCircuitBreaker(new CircuitBreakerStrategyOptions
    {
        FailureRatio = 0.5,
        MinimumThroughput = 10,
        SamplingDuration = TimeSpan.FromSeconds(30),
        BreakDuration = TimeSpan.FromSeconds(15)
    })
    .AddTimeout(TimeSpan.FromSeconds(2)));

public sealed class InventoryService(ResiliencePipelineProvider<string> pipelines, IInventoryApi api)
{
    private readonly ResiliencePipeline _pipeline = pipelines.GetPipeline("inventory");

    public ValueTask<int> GetStockAsync(string sku, CancellationToken ct) =>
        _pipeline.ExecuteAsync(async token => await api.GetStockAsync(sku, token), ct);
}
` }],
      qa: [['Why add jitter to retry delays?', 'Without jitter, many clients that failed together retry at the same moments, creating synchronized load spikes; random jitter spreads the retries out.']],
      related: ['retry-backoff', 'circuit-breaker', 'httpclient-factory', 'bulkhead']
    },
    {
      id: 'messaging-libraries',
      title: 'Messaging libraries',
      level: 3,
      tags: ['masstransit', 'wolverine', 'nservicebus', 'rabbitmq'],
      summary: 'Messaging frameworks sit on top of brokers (RabbitMQ, Azure Service Bus, Amazon SQS, Kafka) and provide consumers, retries, outbox, sagas and dead-lettering so you do not hand-roll them.',
      table: {
        title: 'Options',
        head: ['Library', 'Licence', 'Notes'],
        rows: [
          ['MassTransit', 'v8 Apache 2.0; v9 commercial', 'Very popular; sagas, outbox, many transports'],
          ['Wolverine', 'MIT', 'Mediator plus messaging, strong outbox and Marten integration'],
          ['NServiceBus', 'Commercial', 'Mature, enterprise support, ServicePulse tooling'],
          ['Rebus', 'MIT', 'Lightweight service bus'],
          ['Raw SDKs', 'Free', 'Azure.Messaging.ServiceBus, RabbitMQ.Client, Confluent.Kafka: full control, more work']
        ]
      },
      points: [
        'Consumers must be idempotent: brokers deliver at least once.',
        'Use the transactional outbox so database changes and published messages stay consistent.',
        'Configure retries with delays and move poison messages to an error or dead-letter queue.',
        'Version message contracts carefully; publishers and consumers deploy independently.'
      ],
      code: [{ name: 'MassTransit', src: c`
builder.Services.AddMassTransit(x =>
{
    x.AddConsumer<OrderPlacedConsumer>();
    x.AddEntityFrameworkOutbox<ShopDb>(o => { o.UsePostgres(); o.UseBusOutbox(); });

    x.UsingRabbitMq((context, cfg) =>
    {
        cfg.Host(builder.Configuration.GetConnectionString("bus"));
        cfg.UseMessageRetry(r => r.Exponential(5, TimeSpan.FromSeconds(1), TimeSpan.FromMinutes(1), TimeSpan.FromSeconds(5)));
        cfg.ConfigureEndpoints(context);
    });
});

public record OrderPlaced(Guid OrderId, string CustomerEmail, decimal Total);

public sealed class OrderPlacedConsumer(IEmailSender email) : IConsumer<OrderPlaced>
{
    public Task Consume(ConsumeContext<OrderPlaced> context) =>
        email.SendAsync(context.Message.CustomerEmail, "Thanks for your order", context.CancellationToken);
}

// Publishing (saved atomically with the order thanks to the outbox)
await publishEndpoint.Publish(new OrderPlaced(order.Id, order.Email, order.Total), ct);
await db.SaveChangesAsync(ct);
` }],
      qa: [['Why must message consumers be idempotent?', 'Brokers guarantee at-least-once delivery, so the same message can arrive more than once after retries or failures; processing it twice must not cause duplicate effects.']],
      related: ['pub-sub', 'outbox', 'idempotent-consumer', 'saga']
    },
    {
      id: 'background-jobs',
      title: 'Background job schedulers',
      level: 2,
      tags: ['hangfire', 'quartz', 'scheduling', 'cron'],
      summary: 'When jobs must survive restarts, retry on failure, run on a schedule or be spread across instances, use a scheduler with persistent storage: Hangfire or Quartz.NET.',
      points: [
        '**Hangfire** stores jobs in SQL Server, PostgreSQL or Redis; fire-and-forget, delayed, recurring (cron) and continuations; includes a dashboard.',
        '**Quartz.NET** is a full scheduler with cron triggers, calendars, clustering and DI integration.',
        'Jobs should be idempotent and small; pass IDs, not large objects.',
        'Secure the Hangfire dashboard; it can trigger and delete jobs.'
      ],
      code: [{ name: 'Hangfire', src: c`
builder.Services.AddHangfire(c => c.UsePostgreSqlStorage(o => o.UseNpgsqlConnection(connString)));
builder.Services.AddHangfireServer();

app.MapHangfireDashboard("/jobs").RequireAuthorization("admin");

BackgroundJob.Enqueue<IEmailSender>(s => s.SendWelcomeAsync(userId, CancellationToken.None));
BackgroundJob.Schedule<IReminderService>(s => s.RemindAsync(cartId), TimeSpan.FromHours(24));
RecurringJob.AddOrUpdate<ReportJob>("nightly-sales", j => j.RunAsync(), Cron.Daily(2));
` }, { name: 'Quartz', src: c`
builder.Services.AddQuartz(q =>
{
    var key = new JobKey("cleanup");
    q.AddJob<CleanupJob>(key);
    q.AddTrigger(t => t.ForJob(key).WithCronSchedule("0 0 3 * * ?"));   // 03:00 every day
});
builder.Services.AddQuartzHostedService(o => o.WaitForJobsToComplete = true);

[DisallowConcurrentExecution]
public sealed class CleanupJob(ISessionRepository sessions) : IJob
{
    public Task Execute(IJobExecutionContext context) =>
        sessions.DeleteExpiredAsync(context.CancellationToken);
}
` }],
      qa: [['When should you use Hangfire or Quartz instead of a BackgroundService?', 'When jobs need persistence across restarts, automatic retries, schedules such as cron, or coordination across multiple app instances.']],
      related: ['background-services', 'timers']
    },
    {
      id: 'refit',
      title: 'Refit',
      level: 2,
      tags: ['refit', 'http', 'rest client'],
      summary: 'Refit turns a C# interface into a REST client: annotate methods with HTTP verbs and routes, and a source generator implements the calls.',
      points: [
        'Route parameters, query strings (`[Query]`), headers (`[Header]`) and bodies (`[Body]`) come from method parameters.',
        'Register with `AddRefitClient<T>()`, which returns an `IHttpClientBuilder`, so resilience handlers and delegating handlers still apply.',
        'Return `ApiResponse<T>` to inspect status codes without exceptions.',
        'Kiota or NSwag generate clients from OpenAPI when the API is large or changes often.'
      ],
      code: [{ src: c`
public interface IGitHubApi
{
    [Get("/users/{user}")]
    Task<GitHubUser> GetUserAsync(string user, CancellationToken ct = default);

    [Get("/repos/{owner}/{repo}/issues")]
    Task<ApiResponse<List<Issue>>> GetIssuesAsync(string owner, string repo, [Query] string state = "open");

    [Post("/repos/{owner}/{repo}/issues")]
    Task<Issue> CreateIssueAsync(string owner, string repo, [Body] NewIssue issue, [Header("Authorization")] string token);
}

builder.Services.AddRefitClient<IGitHubApi>()
    .ConfigureHttpClient(c => c.BaseAddress = new Uri("https://api.github.com"))
    .AddStandardResilienceHandler();

var issues = await github.GetIssuesAsync("dotnet", "runtime");
if (issues.IsSuccessStatusCode) Console.WriteLine(issues.Content!.Count);
` }],
      qa: [['How does Refit integrate with IHttpClientFactory?', 'AddRefitClient returns an IHttpClientBuilder, so the generated client uses factory-managed HttpClients and can add delegating and resilience handlers.']],
      related: ['httpclient-factory', 'proxy', 'polly-resilience']
    },
    {
      id: 'scrutor',
      title: 'Scrutor',
      level: 2,
      tags: ['scrutor', 'di', 'decorator', 'assembly scanning'],
      summary: 'Scrutor adds assembly scanning and decorator registration to the built-in DI container, so you do not register dozens of handlers by hand.',
      points: [
        '`Scan` finds classes by convention and registers them with a lifetime.',
        '`Decorate<TService, TDecorator>()` wraps an existing registration: caching, logging, retries.',
        'Scanning hides registrations; keep conventions simple and documented.',
        'For AOT-friendly registration, source-generated alternatives (such as Injectio) exist.'
      ],
      code: [{ src: c`
builder.Services.Scan(scan => scan
    .FromAssemblyOf<PlaceOrderHandler>()
    .AddClasses(c => c.AssignableTo(typeof(ICommandHandler<>)))
        .AsImplementedInterfaces()
        .WithScopedLifetime()
    .AddClasses(c => c.Where(t => t.Name.EndsWith("Repository")))
        .AsMatchingInterface()
        .WithScopedLifetime());

builder.Services.AddScoped<IProductRepository, EfProductRepository>();
builder.Services.Decorate<IProductRepository, CachedProductRepository>();   // cache wraps EF
builder.Services.Decorate<IProductRepository, LoggingProductRepository>();  // logging wraps cache
` }],
      qa: [['What does Scrutor Decorate do?', 'It replaces an existing registration with a decorator that receives the original implementation, letting you layer behaviours such as caching or logging.']],
      related: ['decorator', 'dependency-injection']
    },
    {
      id: 'result-libraries',
      title: 'Result and union libraries',
      level: 2,
      tags: ['erroror', 'oneof', 'fluentresults', 'results'],
      summary: 'Result libraries model success or failure as return values instead of exceptions, making expected failures explicit in method signatures.',
      points: [
        '**ErrorOr**: `ErrorOr<T>` with typed errors (NotFound, Validation, Conflict) and `Match` helpers.',
        '**OneOf**: discriminated unions such as `OneOf<Order, NotFound, ValidationFailed>`.',
        '**FluentResults**: `Result<T>` with reasons, metadata and chaining.',
        'Use results for expected business outcomes; keep exceptions for bugs and infrastructure failures.',
        'Map results to HTTP responses in one place, for example an extension method that converts errors to ProblemDetails.'
      ],
      code: [{ src: c`
public async Task<ErrorOr<Order>> ShipAsync(Guid id, CancellationToken ct)
{
    var order = await _orders.FindAsync(id, ct);
    if (order is null) return Error.NotFound("Order.NotFound", $"Order {id} does not exist.");
    if (!order.IsPaid) return Error.Conflict("Order.NotPaid", "Only paid orders can ship.");

    order.Ship(_time.GetUtcNow());
    await _orders.SaveAsync(order, ct);
    return order;
}

app.MapPost("/orders/{id:guid}/ship", async (Guid id, OrderService svc, CancellationToken ct) =>
    (await svc.ShipAsync(id, ct)).Match(
        order => Results.Ok(order.ToDto()),
        errors => errors[0].Type switch
        {
            ErrorType.NotFound => Results.NotFound(),
            ErrorType.Conflict => Results.Conflict(errors[0].Description),
            _ => Results.Problem()
        }));
` }],
      qa: [['When should you return a result instead of throwing an exception?', 'For expected, recoverable business outcomes (not found, validation failed, rule violated); exceptions should signal unexpected failures and bugs.']],
      related: ['result-pattern', 'error-handling', 'exceptions']
    },
    {
      id: 'yarp',
      title: 'YARP reverse proxy',
      level: 3,
      tags: ['yarp', 'reverse proxy', 'gateway'],
      summary: 'YARP (Yet Another Reverse Proxy) is Microsoft\'s toolkit for building fast reverse proxies and API gateways in ASP.NET Core, configured from JSON or code.',
      points: [
        '**Routes** match incoming requests; **clusters** list destination servers with load balancing and health checks.',
        'Because it runs in the ASP.NET Core pipeline, you can add auth, rate limiting, caching and transforms with normal middleware.',
        'Common uses: API gateway, BFF, strangler-fig migration from a legacy system, path-based routing.',
        'Configuration can reload at run time from config files or a custom provider.'
      ],
      code: [{ name: 'Program.cs', src: c`
builder.Services.AddReverseProxy().LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));
builder.Services.AddAuthentication().AddJwtBearer();
builder.Services.AddAuthorization();

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();
app.MapReverseProxy();
app.Run();
` }, { name: 'appsettings.json', lang: 'json', src: c`
{
  "ReverseProxy": {
    "Routes": {
      "orders": {
        "ClusterId": "orders",
        "AuthorizationPolicy": "default",
        "Match": { "Path": "/api/orders/{**rest}" },
        "Transforms": [ { "PathPattern": "/orders/{**rest}" } ]
      },
      "legacy": {
        "ClusterId": "legacy",
        "Match": { "Path": "{**catch-all}" }
      }
    },
    "Clusters": {
      "orders": {
        "LoadBalancingPolicy": "RoundRobin",
        "Destinations": {
          "a": { "Address": "http://orders-1:8080" },
          "b": { "Address": "http://orders-2:8080" }
        }
      },
      "legacy": { "Destinations": { "old": { "Address": "http://legacy-monolith" } } }
    }
  }
}
` }],
      qa: [['How can YARP support a strangler-fig migration?', 'Route the migrated paths to the new services and send everything else to the legacy system with a catch-all route, then move routes over one by one.']],
      related: ['api-gateway', 'strangler-fig', 'backend-for-frontend']
    },
    {
      id: 'identity-libraries',
      title: 'Identity and auth libraries',
      level: 3,
      tags: ['identity', 'oauth', 'openid connect'],
      summary: 'Do not build your own token server. Use ASP.NET Core Identity for user management, and a standards-based provider (hosted or self-hosted) for OAuth 2.0 and OpenID Connect.',
      table: {
        title: 'Options',
        head: ['Option', 'What it is', 'Licence'],
        rows: [
          ['ASP.NET Core Identity', 'User store, password hashing, 2FA, lockout, `MapIdentityApi` endpoints', 'Free, built in'],
          ['Duende IdentityServer', 'Full OpenID Connect and OAuth 2.0 server', 'Commercial (free community edition for small companies)'],
          ['OpenIddict', 'OpenID Connect server and client libraries', 'Apache 2.0'],
          ['Keycloak', 'Self-hosted identity server (Java)', 'Apache 2.0'],
          ['Entra ID, Auth0, Okta, Cognito', 'Hosted identity platforms', 'Commercial SaaS']
        ]
      },
      points: [
        'Use Authorization Code with PKCE for browser and mobile apps; Client Credentials for service-to-service.',
        'Store as few tokens as possible in browsers; prefer the BFF pattern with secure cookies.',
        'Validate tokens with the standard JWT bearer handler; do not parse them by hand.'
      ],
      code: [{ src: c`
// ASP.NET Core Identity with API endpoints (.NET 8+)
builder.Services.AddDbContext<AppIdentityDb>(o => o.UseNpgsql(conn));
builder.Services.AddIdentityApiEndpoints<IdentityUser>()
    .AddEntityFrameworkStores<AppIdentityDb>();
builder.Services.AddAuthorization();

app.MapIdentityApi<IdentityUser>();      // /register, /login, /refresh, /manage/2fa ...
app.MapGet("/me", (ClaimsPrincipal u) => u.Identity!.Name).RequireAuthorization();
` }],
      qa: [['Which OAuth 2.0 flow should a single-page app or mobile app use?', 'Authorization Code with PKCE (ideally via a backend-for-frontend so tokens stay on the server).']],
      related: ['authentication', 'authorization', 'backend-for-frontend']
    },
    {
      id: 'utility-libraries',
      title: 'Handy utility libraries',
      level: 1,
      tags: ['humanizer', 'nodatime', 'csvhelper', 'spectre'],
      summary: 'Small, focused packages that save hours: human-friendly text, correct time handling, CSV, Excel, PDFs, images, CLIs and Markdown.',
      table: {
        title: 'Worth knowing',
        head: ['Package', 'Use it for', 'Licence notes'],
        rows: [
          ['Humanizer', '"3 hours ago", pluralise, ordinal numbers', 'MIT'],
          ['NodaTime', 'Correct dates, times and time zones', 'Apache 2.0'],
          ['CsvHelper', 'Reading and writing CSV with mapping', 'MS-PL / Apache 2.0'],
          ['ClosedXML', 'Creating Excel files without Office', 'MIT'],
          ['QuestPDF', 'PDF generation with a fluent C# API', 'Free community licence under revenue threshold'],
          ['ImageSharp', 'Image processing', 'Six Labors split licence'],
          ['Spectre.Console', 'Beautiful console output, prompts, tables', 'MIT'],
          ['System.CommandLine', 'Parsing command-line arguments', 'MIT'],
          ['Markdig', 'Markdown to HTML', 'BSD-2']
        ]
      },
      code: [{ src: c`
Console.WriteLine(DateTime.UtcNow.AddHours(-3).Humanize());     // "3 hours ago"
Console.WriteLine("order_line_item".Humanize());                  // "Order line item"
Console.WriteLine(3.Ordinalize());                                // "3rd"

using var reader = new StreamReader("orders.csv");
using var csv = new CsvReader(reader, CultureInfo.InvariantCulture);
var rows = csv.GetRecords<OrderRow>().ToList();

AnsiConsole.Write(new Table()
    .AddColumn("Sku").AddColumn("Qty")
    .AddRow("MUG-1", "2")
    .AddRow("PEN-9", "10"));
` }],
      qa: [['Which library would you use for time-zone-correct scheduling across countries?', 'NodaTime, which models instants, local dates and zoned times explicitly with the IANA time-zone database.']],
      related: ['dates-times', 'nuget']
    },
    {
      id: 'dotnet-ai',
      title: 'AI with Microsoft.Extensions.AI',
      level: 2,
      tags: ['ai', 'llm', 'ichatclient', 'embeddings'],
      summary: 'Microsoft.Extensions.AI defines provider-neutral abstractions such as `IChatClient` and `IEmbeddingGenerator`, so app code can call LLMs and switch providers without rewrites. Middleware adds tool calling, caching and telemetry.',
      points: [
        '`IChatClient.GetResponseAsync` and `GetStreamingResponseAsync` work the same across providers that implement the abstraction.',
        '`ChatClientBuilder` composes middleware: `UseFunctionInvocation()` for tools, `UseDistributedCache()`, `UseOpenTelemetry()`.',
        '`AIFunctionFactory.Create(method)` exposes C# methods as tools the model can call.',
        '`GetResponseAsync<T>()` asks for structured output deserialized into your type.',
        'For agents and orchestration, look at the Microsoft Agent Framework (the successor to Semantic Kernel and AutoGen). Keep API keys out of source control, review prompts like code, and log token usage.'
      ],
      code: [{ src: c`
IChatClient chat = new ChatClientBuilder(providerClient)   // any provider that implements IChatClient
    .UseFunctionInvocation()
    .UseOpenTelemetry()
    .Build();

var options = new ChatOptions
{
    Tools = [AIFunctionFactory.Create(GetOrderStatus, description: "Gets the status of an order by id")]
};

ChatResponse reply = await chat.GetResponseAsync(
    [new(ChatRole.System, "You are a support assistant for an online shop."),
     new(ChatRole.User, "Where is order 7f3c?")],
    options, ct);
Console.WriteLine(reply.Text);

// Structured output
var summary = await chat.GetResponseAsync<TicketSummary>($"Summarise this ticket: {ticketText}", cancellationToken: ct);

// Streaming
await foreach (var update in chat.GetStreamingResponseAsync("Write a short product description for a mug", cancellationToken: ct))
    Console.Write(update.Text);

static string GetOrderStatus(string orderId) => orderId.StartsWith("7f") ? "Shipped" : "Processing";
public record TicketSummary(string Category, string Sentiment, string OneLine);
` }],
      qa: [['What is the benefit of coding against IChatClient instead of a provider SDK directly?', 'App code and middleware (tool calling, caching, telemetry) stay the same when you switch or mix model providers, and the abstraction is easy to fake in tests.']],
      related: ['simd-vectors', 'opentelemetry']
    }
  ]
});
