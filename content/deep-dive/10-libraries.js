DN.deepDive({
  'serilog': {
    details: [
      "Serilog is the most popular structured logging library for .NET. Every log event carries named properties (`OrderId = 1042`, `Elapsed = 18.4`) in addition to its rendered message, and **sinks** send events to the console, files, Seq, Elasticsearch, Grafana Loki, Application Insights, OpenTelemetry and many other destinations. Structured events can be filtered and aggregated by property instead of searched as text.",
      "### How it fits into ASP.NET Core",
      "Serilog plugs in as the logging provider behind `Microsoft.Extensions.Logging`, so application code keeps injecting `ILogger<T>` and writing message templates. `AddSerilog` configures the pipeline, usually from the `Serilog` section of configuration with `ReadFrom.Configuration`, which means minimum levels, per-namespace overrides, sinks and enrichers can differ per environment without code changes.",
      "### Startup and request logging",
      "Errors that happen while the host is being built, such as a missing connection string or a bad configuration value, occur before the configured logger exists. A **bootstrap logger** created at the very top of `Program.cs` captures them, and the configured logger replaces it once the host is ready. `UseSerilogRequestLogging()` replaces ASP.NET Core's several per-request framework messages with a single event containing method, path, status code and elapsed time, which you can enrich with user or tenant information.",
      "### Enrichment and context",
      "Enrichers attach properties to every event: machine name, environment, application version, thread id. `LogContext.PushProperty` adds properties to every event written within a scope, which is how correlation ids, tenant ids and message ids flow into all logs of a request or message handler. Combined with a log backend that indexes properties, this makes it possible to find everything that happened for one order or one request across all services."
    ],
    examples: [
      c`
// Program.cs: everything about logging comes from configuration
builder.Services.AddSerilog((services, lc) => lc
    .ReadFrom.Configuration(builder.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext());

// appsettings.json
// "Serilog": {
//   "MinimumLevel": {
//     "Default": "Information",
//     "Override": { "Microsoft.AspNetCore": "Warning", "Shop.Payments": "Debug" }
//   },
//   "WriteTo": [ { "Name": "Console" }, { "Name": "Seq", "Args": { "serverUrl": "http://seq:5341" } } ]
// }

// Turn up one namespace in one environment with an environment variable, no rebuild:
//   Serilog__MinimumLevel__Override__Shop.Payments=Verbose
`,
      c`
Log.Logger = new LoggerConfiguration()
    .WriteTo.Console()
    .CreateBootstrapLogger();          // replaced by the configured logger once the host is built

try
{
    Log.Information("Starting Shop.Api");
    var builder = WebApplication.CreateBuilder(args);
    builder.Services.AddSerilog((services, lc) => lc
        .ReadFrom.Configuration(builder.Configuration)
        .ReadFrom.Services(services));

    var app = builder.Build();
    app.Run();
}
catch (Exception ex)
{
    // A missing connection string or invalid options would otherwise vanish without a trace
    Log.Fatal(ex, "Shop.Api terminated unexpectedly");
}
finally
{
    Log.CloseAndFlush();               // send buffered events before the process exits
}
`,
      c`
app.UseSerilogRequestLogging(o =>
{
    o.EnrichDiagnosticContext = (diagnostics, http) =>
    {
        diagnostics.Set("UserId", http.User.FindFirstValue("sub") ?? "anonymous");
        diagnostics.Set("ClientIp", http.Connection.RemoteIpAddress?.ToString() ?? "unknown");
    };
});

// One event per request, with properties you can query:
//   HTTP GET /api/orders/1042 responded 200 in 18.4213 ms
// Set "Microsoft.AspNetCore": "Warning" so the framework's own per-request messages disappear.
`,
      c`
builder.Services.AddSerilog((services, lc) => lc
    .ReadFrom.Configuration(builder.Configuration)
    .Enrich.FromLogContext()
    .Enrich.WithMachineName()                 // package Serilog.Enrichers.Environment
    .Enrich.WithEnvironmentName()
    .Enrich.WithProperty("Service", "shop-api"));

// Every event logged during this request carries CorrelationId
app.Use(async (http, next) =>
{
    string correlationId = http.Request.Headers["X-Correlation-ID"].FirstOrDefault() ?? http.TraceIdentifier;
    http.Response.Headers["X-Correlation-ID"] = correlationId;
    using (LogContext.PushProperty("CorrelationId", correlationId))
        await next(http);
});
`,
      c`
public sealed class RefundService(ILogger<RefundService> logger)
{
    public void Refund(Order order, decimal amount)
    {
        // Plain Microsoft.Extensions.Logging: no Serilog types in application code
        logger.LogInformation("Refunded {Amount} on order {OrderId}", amount, order.Id);
    }
}
// Serilog receives a structured event with Amount and OrderId properties.
// Replacing Serilog with another provider changes Program.cs, not this class.
`
    ]
  },

  'system-text-json': {
    details: [
      "System.Text.Json (STJ) is the JSON library built into .NET. It is fast and allocation-conscious, works on UTF-8 bytes directly, supports source generation for reflection-free serialization, and is what ASP.NET Core, `HttpClient` extensions (`GetFromJsonAsync`, `PostAsJsonAsync`) and most of the modern stack use by default.",
      "### Options and defaults",
      "Behaviour is controlled by `JsonSerializerOptions`: naming policy, case sensitivity, null handling, enum conversion, number handling, converters. The **Web** defaults (`JsonSerializerDefaults.Web`, or the ready-made `JsonSerializerOptions.Web` in .NET 9+) use camelCase property names, case-insensitive reading and allow numbers in quotes, matching what ASP.NET Core uses for requests and responses. An options instance caches metadata about every type it has seen, so create it once and reuse it; the CA1869 analyzer flags options created per call.",
      "### Source generation",
      "By default STJ discovers type shapes with reflection at run time. A `JsonSerializerContext` with `[JsonSerializable]` attributes makes the compiler generate that metadata (and optionally the serialization code) at build time, which improves startup, reduces memory, and is required for trimming and Native AOT, where reflection-based serialization is unavailable.",
      "### Polymorphism and dynamic JSON",
      "Serializing a base type writes only the base type's properties unless you opt in to polymorphism with `[JsonPolymorphic]` and `[JsonDerivedType]`, which adds a type discriminator property and restricts deserialization to the declared types (no arbitrary type loading, unlike Newtonsoft's `TypeNameHandling`). For JSON without a matching class, such as webhooks or partial documents, `JsonNode` offers a mutable DOM and `JsonDocument` a fast read-only one. Newtonsoft.Json remains fine in existing code that depends on its features, but new code should prefer STJ."
    ],
    examples: [
      c`
var order = new OrderDto(1042, "Paid", 38.97m);

string json = JsonSerializer.Serialize(order, JsonSerializerOptions.Web);
// {"orderId":1042,"status":"Paid","total":38.97}

// Reading is case-insensitive, and numbers may arrive as strings
var parsed = JsonSerializer.Deserialize<OrderDto>(
    """{"ORDERID":1042,"Status":"Paid","total":"38.97"}""", JsonSerializerOptions.Web);

public sealed record OrderDto(int OrderId, string Status, decimal Total);
`,
      c`
// Slow: every call creates new options and rebuilds metadata for OrderDto (analyzer CA1869)
string Slow(OrderDto o) => JsonSerializer.Serialize(o, new JsonSerializerOptions(JsonSerializerDefaults.Web));

// Fast: one shared instance, configured once
public static class ShopJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Converters = { new JsonStringEnumConverter() }      // "Shipped" instead of 2
    };
}

string Fast(OrderDto o) => JsonSerializer.Serialize(o, ShopJson.Options);
`,
      c`
[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(OrderDto))]
[JsonSerializable(typeof(List<OrderDto>))]
internal partial class ShopJsonContext : JsonSerializerContext { }

// Metadata generated at build time: no reflection, trimming- and AOT-safe
string json = JsonSerializer.Serialize(order, ShopJsonContext.Default.OrderDto);
OrderDto? back = JsonSerializer.Deserialize(json, ShopJsonContext.Default.OrderDto);

// Minimal APIs (required with Native AOT):
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.TypeInfoResolverChain.Insert(0, ShopJsonContext.Default));
`,
      c`
[JsonPolymorphic(TypeDiscriminatorPropertyName = "type")]
[JsonDerivedType(typeof(CardPayment), "card")]
[JsonDerivedType(typeof(BankTransfer), "bank")]
public abstract record Payment(decimal Amount);

public sealed record CardPayment(decimal Amount, string Last4) : Payment(Amount);
public sealed record BankTransfer(decimal Amount, string Iban) : Payment(Amount);

Payment payment = new CardPayment(59.90m, "4242");
string json = JsonSerializer.Serialize(payment, JsonSerializerOptions.Web);
// {"type":"card","last4":"4242","amount":59.90}

Payment back = JsonSerializer.Deserialize<Payment>(json, JsonSerializerOptions.Web)!;   // a CardPayment
// Only the declared types can be created: a payload cannot ask for an arbitrary .NET type.
`,
      c`
// A payment-provider webhook: no class needed to read a few fields
JsonNode evt = JsonNode.Parse(body)!;
string type = evt["type"]!.GetValue<string>();                                   // "charge.refunded"
long refunded = evt["data"]!["object"]!["amount_refunded"]!.GetValue<long>();    // 1500 (cents)

// Read-only and lower allocation: JsonDocument rents pooled memory, so dispose it
using JsonDocument doc = JsonDocument.Parse(body);
string eventId = doc.RootElement.GetProperty("id").GetString()!;

// Existing Newtonsoft.Json code (JObject, custom JsonConverters) can stay; new code uses STJ.
`
    ]
  },

  'mediatr': {
    details: [
      "The mediator pattern decouples the sender of a request from the code that handles it: an endpoint sends a `PlaceOrder` command to a mediator, which finds and invokes the single registered handler. MediatR is the best-known .NET implementation. It is popular with CQRS-style application layers and vertical slice architectures, where each feature is a request, a handler and perhaps a validator.",
      "### Requests, notifications and behaviors",
      "A request (`IRequest<TResponse>`) has exactly one handler and returns a response. A notification (`INotification`) can have zero or more handlers, all invoked when it is published, which suits in-process side effects such as sending a confirmation email and awarding loyalty points. **Pipeline behaviors** wrap every request like middleware, so logging, validation, transactions, caching and performance timing are implemented once instead of in every handler.",
      "### Licensing and alternatives",
      "Since version 13 (2025), MediatR requires a commercial licence for most business use, with a free community edition for small companies and non-commercial use; version 12 remains Apache 2.0. Alternatives include **Mediator** by martinothamar (MIT, source-generated, very fast, `ValueTask`-based), **Wolverine** (a mediator and message bus in one), or no library at all: a small handler interface resolved from dependency injection, with decorators for cross-cutting concerns.",
      "### Use it deliberately",
      "A mediator adds a layer of indirection: 'go to definition' on `Send` leads into the library rather than to the handler, and the flow of a request is harder to follow. For small applications, injecting a service or handler directly is often clearer. Whatever you choose, keep handlers thin: they orchestrate (load, call the domain, save), while business rules live in the domain model where they can be unit tested without the mediator."
    ],
    examples: [
      c`
public sealed record PlaceOrder(string CustomerId, List<CartLine> Lines) : IRequest<OrderPlacedResult>;

public sealed class PlaceOrderHandler(ShopDb db) : IRequestHandler<PlaceOrder, OrderPlacedResult>
{
    public async Task<OrderPlacedResult> Handle(PlaceOrder request, CancellationToken ct)
    {
        var order = Order.Place(request.CustomerId, request.Lines);
        db.Orders.Add(order);
        await db.SaveChangesAsync(ct);
        return new OrderPlacedResult(order.Id, order.Total);
    }
}

// A notification: every handler runs when it is published
public sealed record OrderPlaced(int OrderId) : INotification;

public sealed class SendConfirmationEmail(IMailer mailer) : INotificationHandler<OrderPlaced>
{
    public Task Handle(OrderPlaced n, CancellationToken ct) => mailer.SendOrderConfirmationAsync(n.OrderId, ct);
}

public sealed class AwardLoyaltyPoints(ILoyaltyService loyalty) : INotificationHandler<OrderPlaced>
{
    public Task Handle(OrderPlaced n, CancellationToken ct) => loyalty.AwardForOrderAsync(n.OrderId, ct);
}

// var result = await mediator.Send(new PlaceOrder("cus_381", lines), ct);
// await mediator.Publish(new OrderPlaced(result.OrderId), ct);
`,
      c`
public sealed class ValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken ct)
    {
        foreach (var validator in validators)
        {
            var result = await validator.ValidateAsync(request, ct);
            if (!result.IsValid) throw new ValidationException(result.Errors);
        }
        return await next();                  // the next behavior, or the handler itself
    }
}

builder.Services.AddMediatR(cfg =>
{
    cfg.LicenseKey = builder.Configuration["MediatR:LicenseKey"];
    cfg.RegisterServicesFromAssemblyContaining<PlaceOrderHandler>();
    cfg.AddOpenBehavior(typeof(LoggingBehavior<,>));       // outermost
    cfg.AddOpenBehavior(typeof(ValidationBehavior<,>));
    cfg.AddOpenBehavior(typeof(TransactionBehavior<,>));   // innermost, closest to the handler
});
`,
      c`
// Packages Mediator.Abstractions + Mediator.SourceGenerator (MIT): wiring generated at compile time
builder.Services.AddMediator(o => o.ServiceLifetime = ServiceLifetime.Scoped);

public sealed record GetOrder(int Id) : IRequest<OrderDto?>;

public sealed class GetOrderHandler(ShopDb db) : IRequestHandler<GetOrder, OrderDto?>
{
    public async ValueTask<OrderDto?> Handle(GetOrder request, CancellationToken ct) =>
        await db.Orders
            .Where(o => o.Id == request.Id)
            .Select(o => new OrderDto(o.Id, o.Status.ToString(), o.Total))
            .FirstOrDefaultAsync(ct);
}

// Or no library: a tiny interface of your own, registered in DI
public interface IQueryHandler<TQuery, TResult>
{
    Task<TResult> HandleAsync(TQuery query, CancellationToken ct);
}
`,
      c`
// Through a mediator: "go to definition" on Send lands in library code, not the handler
app.MapPost("/api/orders/{id:int}/cancel", (int id, ISender sender, CancellationToken ct) =>
    sender.Send(new CancelOrder(id), ct));

// Direct: one click from the endpoint to the code that runs
builder.Services.AddScoped<CancelOrderHandler>();
app.MapPost("/api/orders/{id:int}/cancel", (int id, CancelOrderHandler handler, CancellationToken ct) =>
    handler.HandleAsync(id, ct));
`,
      c`
// Thin handler: load, delegate to the domain, save
public sealed class CancelOrderHandler(ShopDb db, TimeProvider clock) : IRequestHandler<CancelOrder, CancelResult>
{
    public async Task<CancelResult> Handle(CancelOrder request, CancellationToken ct)
    {
        var order = await db.Orders.SingleOrDefaultAsync(o => o.Id == request.OrderId, ct);
        if (order is null) return CancelResult.NotFound;

        var result = order.Cancel(request.Reason, clock.GetUtcNow());   // the rules live here
        await db.SaveChangesAsync(ct);
        return result;
    }
}

// Domain model: unit-testable without MediatR, EF Core or DI
public CancelResult Cancel(string reason, DateTimeOffset now)
{
    if (Status == OrderStatus.Shipped) return CancelResult.AlreadyShipped;
    Status = OrderStatus.Cancelled;
    CancelledAt = now;
    CancellationReason = reason;
    return CancelResult.Cancelled;
}
`
    ]
  },

  'object-mapping': {
    details: [
      "Applications constantly copy data between shapes: entities to API DTOs, requests to commands, external payloads to domain objects. Object mapping is that copying, done either by hand or with a library that generates or infers it. The choice affects readability, refactoring safety, performance and, since 2025, licensing.",
      "### Manual mapping",
      "A hand-written `ToDto()` extension method is explicit, debuggable and refactor-safe: renaming a property produces compile errors at every affected mapping, and anyone can see exactly what happens. It is more typing, but for most applications it is the clearest option, and IDE tooling or AI assistants generate the boilerplate quickly.",
      "### Libraries",
      "**Mapperly** is a source generator: you declare partial mapping methods and it writes the mapping code at compile time, with build warnings for unmapped members. It is fast, reflection-free, AOT-safe and free. **Mapster** is convention-based, fast and free, with `ProjectToType<T>()` for `IQueryable` projection. **AutoMapper** is the long-established convention-based mapper; since version 15 (2025) it requires a commercial licence for most business use, and version 14 was the last MIT release. Convention-based mapping configured at run time can fail at run time when names drift, so assert your configuration in tests (`AssertConfigurationIsValid`) if you use it.",
      "### Keep logic out of mappings",
      "Mapping should copy and reshape data. When pricing rules, permissions or status calculations creep into mapping profiles (`MapFrom(s => s.Customer.IsGold ? ... : ...)`), they become invisible to people reading the domain, are rarely tested, and can be applied inconsistently. Compute business values in the domain and let mapping carry the results."
    ],
    examples: [
      { name: 'Manual.cs', src: c`
public static class OrderMappings
{
    public static OrderDto ToDto(this Order order) => new(
        Number: order.Reference,
        Status: order.Status.ToString(),
        CustomerName: order.Customer.Name,
        Lines: order.Lines.Select(l => new OrderLineDto(l.Sku, l.Quantity, l.UnitPrice)).ToList(),
        Total: order.Total);
}
// Rename Order.Reference and the compiler lists every mapping to fix.
// Go to definition shows exactly what happens, and a breakpoint works on any line.
` },
      { name: 'Mapperly.cs', src: c`
[Mapper]
public static partial class OrderMapper
{
    [MapProperty(nameof(Order.Reference), nameof(OrderDto.Number))]
    public static partial OrderDto ToDto(this Order order);    // CustomerName is flattened from Customer.Name

    public static partial IQueryable<OrderDto> ProjectToDto(this IQueryable<Order> orders);   // EF Core translates it
}

// The generator writes ordinary C# at build time (visible under Analyzers in the IDE).
// A target member with no source produces a build warning (RMG012) instead of a silent null.
// var page = await db.Orders.Where(o => o.CustomerId == id).ProjectToDto().ToListAsync(ct);
` },
      c`
// Mapster: configure the exceptions, conventions do the rest
TypeAdapterConfig<Order, OrderDto>.NewConfig()
    .Map(dest => dest.Number, src => src.Reference);    // CustomerName flattens from Customer.Name

OrderDto dto = order.Adapt<OrderDto>();

var page = await db.Orders
    .Where(o => o.CustomerId == customerId)
    .ProjectToType<OrderDto>()                          // SELECT only the columns the DTO needs
    .ToListAsync(ct);
`,
      c`
builder.Services.AddAutoMapper(cfg =>
{
    cfg.LicenseKey = builder.Configuration["AutoMapper:LicenseKey"];   // v15+: required for most commercial use
    cfg.AddMaps(typeof(Program).Assembly);
});

public sealed class OrderProfile : Profile
{
    public OrderProfile() =>
        CreateMap<Order, OrderDto>()
            .ForMember(d => d.Number, o => o.MapFrom(s => s.Reference));
}

// var dto = mapper.Map<OrderDto>(order);
// Without a licence, teams pin AutoMapper 14 (the last MIT version) or move to Mapperly or Mapster.
`,
      c`
// Hidden business rule: the discount is calculated inside a mapping profile
CreateMap<Order, InvoiceDto>()
    .ForMember(d => d.Discount, o => o.MapFrom(s =>
        s.Customer.Tier == Tier.Gold ? s.Total * 0.15m : 0m));
// Nobody looks for pricing here, no test covers it, and the API and PDF invoice can disagree.

// Better: the domain owns the rule, and mapping only copies the result
public decimal Discount => PricingRules.DiscountFor(Customer.Tier, Total);   // on Order
CreateMap<Order, InvoiceDto>();                                              // Discount maps by name
`
    ]
  },

  'fluentvalidation': {
    details: [
      "FluentValidation is a library for building strongly typed validation rules with a fluent API. Instead of attributes scattered over a DTO, each request type gets a validator class that reads like a specification: customer email must be a valid address, an order must have at least one line, express shipping requires a phone number. Validators are ordinary classes, so they can take dependencies and are easy to unit test.",
      "### Rules",
      "Built-in validators cover common checks (`NotEmpty`, `Length`, `InclusiveBetween`, `EmailAddress`, `Matches`). `Must` and `MustAsync` take custom predicates, `When` and `Unless` make rules conditional, `RuleForEach` validates each element of a collection, and `SetValidator` reuses a child validator for nested objects. `WithMessage` and `WithErrorCode` customise the output, and `CascadeMode` controls whether validation stops at the first failure.",
      "### Running validators",
      "Register validators with `AddValidatorsFromAssemblyContaining<T>()` and run them explicitly: inject `IValidator<T>` and call `ValidateAsync` in an endpoint, a reusable endpoint filter, or a mediator pipeline behavior. The result's `ToDictionary()` produces exactly the shape `Results.ValidationProblem` needs for a standard 400 response. The old automatic MVC integration (`FluentValidation.AspNetCore`) is deprecated by the maintainers: it runs inside the synchronous MVC validation pipeline, cannot run async rules, and hides when validation happens.",
      "### Input validation versus business rules",
      "Validators check that input is well formed: required fields, lengths, ranges and formats. Rules that must hold no matter how data enters the system, such as 'a shipped order cannot be changed' or 'stock cannot go negative', belong in the domain model, because background jobs, imports and admin tools bypass request validators. Some checks fit both places; that duplication is acceptable when it gives users clearer errors."
    ],
    examples: [
      c`
public sealed class CreateOrderValidator : AbstractValidator<CreateOrderRequest>
{
    public CreateOrderValidator()
    {
        RuleFor(x => x.CustomerEmail).NotEmpty().EmailAddress();
        RuleFor(x => x.Lines).NotEmpty().WithMessage("An order needs at least one line");
        RuleFor(x => x.ShippingCountry).Length(2).WithMessage("Use a two-letter ISO country code");
    }
}

public sealed record CreateOrderRequest(
    string CustomerEmail, string ShippingCountry, string ShippingMethod,
    string? Phone, string? CouponCode, List<OrderLineRequest> Lines);
public sealed record OrderLineRequest(string Sku, int Quantity);
`,
      c`
public sealed class CreateOrderValidator : AbstractValidator<CreateOrderRequest>
{
    public CreateOrderValidator(ICouponRepository coupons)
    {
        RuleForEach(x => x.Lines).SetValidator(new OrderLineValidator());   // child validator per line

        When(x => x.ShippingMethod == "express", () =>
            RuleFor(x => x.Phone).NotEmpty().WithMessage("Express delivery needs a phone number"));

        RuleFor(x => x.CouponCode!)
            .MustAsync((code, ct) => coupons.IsActiveAsync(code, ct))
            .WithMessage("This coupon code is not valid")
            .When(x => x.CouponCode is not null);
    }
}

public sealed class OrderLineValidator : AbstractValidator<OrderLineRequest>
{
    public OrderLineValidator()
    {
        RuleFor(l => l.Sku).NotEmpty().MaximumLength(32);
        RuleFor(l => l.Quantity).InclusiveBetween(1, 100);
    }
}
`,
      c`
builder.Services.AddValidatorsFromAssemblyContaining<CreateOrderValidator>();   // FluentValidation.DependencyInjectionExtensions

// A reusable endpoint filter: validates the first argument of type T
public sealed class ValidationFilter<T>(IValidator<T> validator) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        T? argument = context.Arguments.OfType<T>().FirstOrDefault();
        if (argument is null) return Results.BadRequest();

        var result = await validator.ValidateAsync(argument, context.HttpContext.RequestAborted);
        return result.IsValid
            ? await next(context)
            : Results.ValidationProblem(result.ToDictionary());   // standard 400 ProblemDetails
    }
}

app.MapPost("/api/orders", (CreateOrderRequest request, OrderService orders) => orders.CreateAsync(request))
   .AddEndpointFilter<ValidationFilter<CreateOrderRequest>>();
`,
      c`
// Deprecated (FluentValidation.AspNetCore): validation runs inside MVC's synchronous pipeline,
// so a MustAsync rule throws AsyncValidatorInvokedSynchronouslyException
builder.Services.AddFluentValidationAutoValidation();

// Recommended: ask for the validator and run it where you can see it
[HttpPost]
public async Task<IActionResult> Create(CreateOrderRequest request,
    [FromServices] IValidator<CreateOrderRequest> validator, CancellationToken ct)
{
    var result = await validator.ValidateAsync(request, ct);
    if (!result.IsValid) return ValidationProblem(new ValidationProblemDetails(result.ToDictionary()));

    var order = await _orders.CreateAsync(request, ct);
    return CreatedAtAction(nameof(Get), new { id = order.Id }, order);
}
`,
      c`
// Input shape: belongs in the validator
RuleFor(x => x.Quantity).InclusiveBetween(1, 100);
RuleFor(x => x.Sku).NotEmpty().MaximumLength(32);

// Business invariant: belongs in the domain, enforced for the API, imports, jobs and admin tools alike
public void AddLine(string sku, int quantity, decimal unitPrice)
{
    if (Status != OrderStatus.Pending)
        throw new DomainException("Only pending orders can be changed");
    if (_lines.Count >= 50)
        throw new DomainException("An order can have at most 50 lines");
    _lines.Add(new OrderLine(sku, quantity, unitPrice));
}
`
    ]
  },

  'polly-resilience': {
    details: [
      "Distributed systems fail in partial, temporary ways: a dropped connection, a pod restarting during a deploy, a database failover, a rate limit. Resilience strategies let an application ride through these **transient faults** instead of turning each one into an error for the user, and stop a struggling dependency from dragging the whole system down.",
      "### Polly v8 and Microsoft.Extensions.Resilience",
      "Polly is the standard .NET resilience library. Version 8 is built around **resilience pipelines**: ordered strategies (retry, circuit breaker, timeout, hedging, rate limiter, fallback) executed around a callback, with built-in telemetry. `Microsoft.Extensions.Resilience` registers named pipelines in DI, and `Microsoft.Extensions.Http.Resilience` attaches them to `HttpClient` as handlers, including a ready-made standard pipeline.",
      "### The core strategies",
      "**Retry** repeats failed operations with exponentially increasing delays and random **jitter**, so thousands of clients do not retry in lockstep. Only retry transient failures and idempotent operations: retrying a card charge that timed out after the provider processed it can charge the customer twice, unless the API supports idempotency keys. A **circuit breaker** tracks failures and, past a threshold, fails calls immediately for a break period, giving the dependency room to recover and the caller a fast fallback. **Timeouts** bound waiting: an overall timeout limits the whole operation including retries, and a per-attempt timeout cuts off a single hung call so the next attempt can start. **Hedging** sends an extra parallel request if the first is slow and uses whichever answers first, which reduces tail latency for idempotent reads at the cost of extra load.",
      "### Order and defaults",
      "Strategies wrap each other in the order they are added: the first added is outermost. `AddStandardResilienceHandler()` applies a well-tested HTTP pipeline (rate limiter, total timeout, retry, circuit breaker, attempt timeout) with sensible defaults. Start from it and tune values from real latency and failure data rather than hand-building a different pipeline for every client."
    ],
    examples: [
      c`
builder.Services.AddResiliencePipeline("stock-sync", pipeline => pipeline
    .AddRetry(new RetryStrategyOptions
    {
        MaxRetryAttempts = 4,
        BackoffType = DelayBackoffType.Exponential,   // about 0.5 s, 1 s, 2 s, 4 s...
        UseJitter = true,                             // ...randomised, so clients spread out
        Delay = TimeSpan.FromMilliseconds(500),
        ShouldHandle = new PredicateBuilder().Handle<HttpRequestException>().Handle<TimeoutRejectedException>()
    }));

// var pipeline = pipelineProvider.GetPipeline("stock-sync");
// await pipeline.ExecuteAsync(async token => await supplier.SyncStockAsync(token), ct);

// Never blindly retry a POST that charges a card: limit retries to safe methods
builder.Services.AddHttpClient<PaymentsClient>()
    .AddStandardResilienceHandler(o => o.Retry.DisableForUnsafeHttpMethods());
`,
      c`
builder.Services.AddResiliencePipeline("carrier-rates", pipeline => pipeline
    .AddCircuitBreaker(new CircuitBreakerStrategyOptions
    {
        FailureRatio = 0.5,                           // open when half of the calls fail...
        MinimumThroughput = 20,                       // ...out of at least 20...
        SamplingDuration = TimeSpan.FromSeconds(30),  // ...within 30 seconds
        BreakDuration = TimeSpan.FromSeconds(15)      // fail fast for 15 s, then allow a trial call
    }));

try
{
    rates = await pipeline.ExecuteAsync(async token => await carrier.GetRatesAsync(parcel, token), ct);
}
catch (BrokenCircuitException)
{
    rates = ShippingRates.FlatRateFallback;   // degrade gracefully instead of waiting on a dead service
}
`,
      c`
builder.Services.AddResiliencePipeline("product-search", pipeline => pipeline
    .AddTimeout(TimeSpan.FromSeconds(10))                         // outer: the whole call, retries included
    .AddRetry(new RetryStrategyOptions { MaxRetryAttempts = 2 })
    .AddTimeout(TimeSpan.FromSeconds(3)));                        // inner: each attempt

// Strategies added first wrap those added later. A hung attempt is cut off at 3 s and retried,
// and the caller never waits more than 10 s in total.
// Pass Polly's token to the operation, or the timeout cannot cancel it:
//   await pipeline.ExecuteAsync(async token => await search.QueryAsync(term, token), ct);
`,
      c`
builder.Services.AddResiliencePipeline<string, HttpResponseMessage>("price-lookup", pipeline => pipeline
    .AddHedging(new HedgingStrategyOptions<HttpResponseMessage>
    {
        MaxHedgedAttempts = 1,                     // at most one extra request...
        Delay = TimeSpan.FromMilliseconds(300)     // ...sent only if the first has not answered in 300 ms
    }));

// Whichever response arrives first wins, and the slower attempt is cancelled.
// Use it only for idempotent reads; it adds load, so it pairs well with replicas or several regions.
// HttpClient shortcut: builder.Services.AddHttpClient<PriceClient>().AddStandardHedgingHandler();
`,
      c`
builder.Services.AddHttpClient<CarrierClient>(c => c.BaseAddress = new Uri("https://api.carrier.example"))
    .AddStandardResilienceHandler(o =>
    {
        o.AttemptTimeout.Timeout = TimeSpan.FromSeconds(5);
        o.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(20);
        o.Retry.MaxRetryAttempts = 2;
    });

// Built-in order: rate limiter -> total timeout -> retry -> circuit breaker -> attempt timeout
// Defaults: 30 s total, 10 s per attempt, 3 retries with exponential backoff and jitter,
// retrying 5xx, 408, 429 and network errors. Tune the numbers from real latency data.
`
    ]
  },

  'messaging-libraries': {
    details: [
      "Messaging libraries sit between your code and a message broker (RabbitMQ, Azure Service Bus, Amazon SQS, Kafka). They handle the plumbing that every message-based system needs: connection management, serialization, routing messages to consumers, retries, error queues, the outbox, sagas and observability. Popular choices are **MassTransit**, **NServiceBus**, **Wolverine**, **Rebus** and **Brighter**.",
      "### At-least-once delivery",
      "Brokers guarantee that a message is delivered at least once, not exactly once: a consumer can crash after doing its work but before acknowledging, and the broker redelivers. Consumers must therefore be **idempotent**, producing the same result when the same message is processed twice, typically by recording processed message ids under a unique constraint in the same transaction as the work, or by making the operation naturally idempotent.",
      "### Consistency between the database and the broker",
      "Saving to the database and then publishing to the broker is two separate operations; if the process dies between them, the order exists but nobody is told. The **transactional outbox** stores outgoing messages in the database in the same transaction as the business data, and a background dispatcher delivers them to the broker afterwards. Most of these libraries implement the outbox (and the matching inbox for deduplication) for EF Core.",
      "### Failures and evolution",
      "Configure quick immediate retries for blips, delayed redelivery for longer outages, and an error or dead-letter queue for messages that still fail, the **poison messages**, so they stop blocking the queue and can be inspected and replayed. Because publishers and consumers deploy independently, message contracts are a public API: add optional fields freely, but treat renames, removals and type changes as breaking and introduce a new message version alongside the old one. MassTransit v8 is Apache 2.0 licensed, while v9 requires a commercial licence."
    ],
    examples: [
      c`
public sealed class ReserveStockConsumer(ShopDb db) : IConsumer<StockReservationRequested>
{
    public async Task Consume(ConsumeContext<StockReservationRequested> context)
    {
        var ct = context.CancellationToken;
        var msg = context.Message;
        Guid messageId = context.MessageId!.Value;

        // The broker may deliver the same message twice
        if (await db.ProcessedMessages.AnyAsync(m => m.MessageId == messageId, ct))
            return;

        var stock = await db.Stock.SingleAsync(s => s.Sku == msg.Sku, ct);
        stock.Reserved += msg.Quantity;
        db.ProcessedMessages.Add(new ProcessedMessage(messageId));   // unique index on MessageId

        await db.SaveChangesAsync(ct);   // one transaction: a concurrent duplicate fails on the unique index
    }
}
// MassTransit's EF Core inbox (part of AddEntityFrameworkOutbox) can do this deduplication for you.
`,
      c`
builder.Services.AddMassTransit(x =>
{
    x.AddEntityFrameworkOutbox<ShopDb>(o =>
    {
        o.UsePostgres();
        o.UseBusOutbox();        // Publish() during a request writes to the outbox table
    });
    x.UsingRabbitMq((context, cfg) => cfg.ConfigureEndpoints(context));
});

// ShopDb.OnModelCreating: the inbox and outbox tables
modelBuilder.AddInboxStateEntity();
modelBuilder.AddOutboxMessageEntity();
modelBuilder.AddOutboxStateEntity();

// In the endpoint: one SaveChanges commits the order AND the message
db.Orders.Add(order);
await publishEndpoint.Publish(new OrderPlaced(order.Id, order.Total), ct);
await db.SaveChangesAsync(ct);   // a background service then delivers the message to RabbitMQ
`,
      c`
builder.Services.AddMassTransit(x =>
{
    x.AddConsumer<ReserveStockConsumer>();
    x.UsingRabbitMq((context, cfg) =>
    {
        cfg.UseDelayedMessageScheduler();                       // RabbitMQ delayed-exchange plugin
        cfg.UseDelayedRedelivery(r => r.Intervals(              // then: try again much later
            TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(30), TimeSpan.FromHours(2)));
        cfg.UseMessageRetry(r => r.Intervals(100, 500, 1000));  // first: quick retries (ms)
        cfg.ConfigureEndpoints(context);
    });
});
// Still failing after all that? The message moves to the "reserve-stock_error" queue
// with the exception in its headers, to inspect, fix and move back.
`,
      c`
// Version 1, consumed by services owned by other teams:
//   public sealed record OrderPlaced(Guid OrderId, decimal Total);

// Safe change: add an optional property. Old consumers ignore it; new ones handle null.
public sealed record OrderPlaced(Guid OrderId, decimal Total, string? Currency = null);

// Breaking change (rename, remove, change a type): publish a new contract alongside the old one
public sealed record OrderPlacedV2(Guid OrderId, Money Total, string CustomerId);

// Publish both until every consumer has moved to OrderPlacedV2, then retire OrderPlaced.
`
    ]
  },

  'background-jobs': {
    details: [
      "Some work should not happen inside an HTTP request: sending emails, generating PDFs, calling slow partner APIs, nightly reports, cleaning up expired data. `BackgroundService` covers simple in-process loops, but it has no persistence, retries, scheduling or visibility. Job schedulers store jobs durably, run them on worker processes, retry failures and show what happened.",
      "### Hangfire",
      "Hangfire stores jobs in SQL Server, PostgreSQL, Redis or other storage, so they survive restarts and are shared by all instances. It supports fire-and-forget jobs, delayed jobs, recurring jobs on cron schedules and continuations that run after another job succeeds. Failed jobs are retried automatically with increasing delays, and a built-in dashboard shows queued, running, succeeded and failed jobs with exception details. Job calls are captured as expressions and their arguments serialized to storage.",
      "### Quartz.NET",
      "Quartz.NET is a full-featured scheduler ported from Java's Quartz: jobs and triggers are separate, triggers support cron expressions with seconds, time zones, calendars that exclude holidays, and misfire policies. With a persistent ADO.NET job store and clustering enabled, several application instances share the schedule and each job fires on exactly one node. It integrates with the generic host and DI through `Quartz.Extensions.Hosting`.",
      "### Designing jobs",
      "Jobs can run twice (a retry after a timeout, a worker crash after completing) so they must be idempotent. Pass small identifiers, not entire objects: arguments are serialized and stored, can be large, and become stale before the job runs. Keep each job short and focused, splitting large batches into many jobs. Treat the dashboard as an admin interface: it can trigger, retry and delete jobs, so protect it with proper authorization."
    ],
    examples: [
      { name: 'Hangfire', src: c`
builder.Services.AddHangfire(c => c.UsePostgreSqlStorage(o => o.UseNpgsqlConnection(connectionString)));
builder.Services.AddHangfireServer();

// Fire-and-forget: runs as soon as a worker is free
string jobId = BackgroundJob.Enqueue<InvoiceMailer>(m => m.SendAsync(orderId, CancellationToken.None));

// Delayed: ask for a review a week after delivery
BackgroundJob.Schedule<ReviewRequester>(r => r.AskForReviewAsync(orderId), TimeSpan.FromDays(7));

// Continuation: export to accounting only after the invoice was sent
BackgroundJob.ContinueJobWith<AccountingExport>(jobId, a => a.ExportInvoiceAsync(orderId));

// Recurring: 06:00 UTC every day
RecurringJob.AddOrUpdate<SalesReport>("daily-sales-report", r => r.SendAsync(), Cron.Daily(6));

// Hangfire replaces CancellationToken.None with a token that fires on shutdown or job deletion.
` },
      { name: 'Quartz', src: c`
builder.Services.AddQuartz(q =>
{
    var job = new JobKey("nightly-stock-sync");
    q.AddJob<StockSyncJob>(o => o.WithIdentity(job));
    q.AddTrigger(t => t
        .ForJob(job)
        .WithIdentity("nightly-stock-sync-trigger")
        .WithCronSchedule("0 0 2 ? * MON-FRI",          // sec min hour day month weekday: 02:00 on weekdays
            c => c.InTimeZone(TimeZoneInfo.FindSystemTimeZoneById("Europe/Amsterdam"))));

    q.UsePersistentStore(s =>
    {
        s.UsePostgres(connectionString);
        s.UseClustering();                // several instances, and each firing runs on exactly one
        s.UseSystemTextJsonSerializer();
    });
});
builder.Services.AddQuartzHostedService(o => o.WaitForJobsToComplete = true);

[DisallowConcurrentExecution]
public sealed class StockSyncJob(ISupplierStockSync sync) : IJob
{
    public Task Execute(IJobExecutionContext context) => sync.RunAsync(context.CancellationToken);
}
` },
      c`
// Bad: the whole order is serialized into job storage. It is stale by the time the job runs,
// and large object graphs bloat the jobs table.
BackgroundJob.Enqueue<InvoiceMailer>(m => m.SendAsync(order));

// Good: pass the id; the job loads current data and is safe to run twice
BackgroundJob.Enqueue<InvoiceMailer>(m => m.SendAsync(order.Id, CancellationToken.None));

public sealed class InvoiceMailer(ShopDb db, IMailer mailer, TimeProvider clock)
{
    public async Task SendAsync(int orderId, CancellationToken ct)
    {
        var order = await db.Orders.SingleAsync(o => o.Id == orderId, ct);
        if (order.InvoiceSentAt is not null) return;          // a retry does not email twice

        await mailer.SendInvoiceAsync(order, ct);
        order.InvoiceSentAt = clock.GetUtcNow();
        await db.SaveChangesAsync(ct);
    }
}
`,
      c`
app.UseAuthentication();
app.UseAuthorization();

// By default only local requests may open the dashboard. In production, use a real policy.
app.MapHangfireDashboard("/ops/jobs", new DashboardOptions
{
    Authorization = [],      // remove the local-only filter: the endpoint policy below decides
    IsReadOnlyFunc = context => !context.GetHttpContext().User.IsInRole("ops-admin")
}).RequireAuthorization("OpsStaff");

// Ops staff can look; only ops admins can trigger, retry or delete jobs.
`
    ]
  },

  'refit': {
    details: [
      "Refit turns a C# interface into a typed REST client. You describe the API with attributes such as `[Get(\"/v2/shipments/{trackingNumber}\")]`, and a source generator writes the implementation that builds URLs, serializes bodies, sends requests through `HttpClient` and deserializes responses. Calling code depends only on the interface, which is easy to fake in tests.",
      "### Describing requests",
      "Method parameters map to parts of the request: placeholders in the route template become path segments, `[Query]` parameters become query strings (objects are flattened into several parameters), `[Header]` adds headers, and `[Body]` is serialized as JSON by default (or form data). A `CancellationToken` parameter flows to the request. Static headers can be declared on the interface or method with `[Headers]`.",
      "### Integration with HttpClientFactory",
      "`AddRefitClient<T>()` registers the interface and returns an `IHttpClientBuilder`, so everything that works with typed `HttpClient`s still applies: base address configuration, `DelegatingHandler`s for API keys or tokens, `AddStandardResilienceHandler()` for retries and circuit breaking, and proper handler lifetime management.",
      "### Errors and alternatives",
      "By default a non-success status code throws `ApiException`. Returning `ApiResponse<T>` (or `IApiResponse<T>`) instead lets you inspect the status code, headers, content and error without exceptions, which suits APIs where 404 or 409 are normal outcomes. For large APIs or APIs that change often, generating clients from an OpenAPI description with **Kiota** or **NSwag** avoids maintaining interfaces by hand."
    ],
    examples: [
      c`
public interface ICarrierApi
{
    [Get("/v2/shipments/{trackingNumber}")]
    Task<Shipment> GetShipmentAsync(string trackingNumber, CancellationToken ct);

    [Get("/v2/rates")]                                     // ?FromPostcode=1012AB&ToCountry=DE&WeightKg=2.5
    Task<RateQuote[]> GetRatesAsync([Query] RateRequest request, CancellationToken ct);

    [Post("/v2/shipments")]
    Task<ShipmentCreated> CreateShipmentAsync(
        [Body] CreateShipment shipment,
        [Header("Idempotency-Key")] string idempotencyKey,  // safe to retry: the carrier deduplicates
        CancellationToken ct);
}

public sealed record RateRequest(string FromPostcode, string ToCountry, decimal WeightKg);
`,
      c`
builder.Services.AddTransient<CarrierApiKeyHandler>();

builder.Services
    .AddRefitClient<ICarrierApi>()
    .ConfigureHttpClient(c => c.BaseAddress = new Uri("https://api.carrier.example"))
    .AddHttpMessageHandler<CarrierApiKeyHandler>()    // adds the API key header to every request
    .AddStandardResilienceHandler();                   // still a normal IHttpClientBuilder

public sealed class CarrierApiKeyHandler(IConfiguration config) : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        request.Headers.Add("X-Api-Key", config["Carrier:ApiKey"]);
        return base.SendAsync(request, ct);
    }
}
`,
      c`
// In ICarrierApi:
[Get("/v2/shipments/{trackingNumber}")]
Task<ApiResponse<Shipment>> TryGetShipmentAsync(string trackingNumber, CancellationToken ct);

// In the endpoint: 404 is a normal outcome here, not an exception
using var response = await carrier.TryGetShipmentAsync(trackingNumber, ct);

if (response.StatusCode == HttpStatusCode.NotFound)
    return Results.NotFound($"Unknown tracking number {trackingNumber}");
if (!response.IsSuccessStatusCode)
    return Results.Problem($"The carrier returned {(int)response.StatusCode}", statusCode: 502);

return Results.Ok(response.Content);
`,
      { lang: 'sh', src: c`
# Kiota (Microsoft): generate a client from the carrier's OpenAPI description
dotnet tool install -g Microsoft.OpenApi.Kiota
kiota generate -l CSharp -d https://api.carrier.example/openapi.json \
  -c CarrierClient -n Shop.Integrations.Carrier -o src/Shop.Integrations/Carrier

# NSwag: one C# file with a client class and DTOs
nswag openapi2csclient /input:https://api.carrier.example/openapi.json \
  /classname:CarrierClient /namespace:Shop.Integrations.Carrier /output:CarrierClient.g.cs

# Regenerate whenever the API changes, and commit the result for review.
` }
    ]
  },

  'scrutor': {
    details: [
      "Scrutor adds two features to the built-in `Microsoft.Extensions.DependencyInjection` container: **assembly scanning**, which registers types by convention instead of one line per service, and **decoration**, which wraps an existing registration with another implementation of the same interface.",
      "### Scanning",
      "`Scan` selects assemblies, filters classes (by base type, interface, namespace, attribute or name), chooses how to register them (as their implemented interfaces, as themselves, or as a matching interface such as `IFoo` for `Foo`), and sets a lifetime. One call can register every command handler or every repository in an assembly, and new ones are picked up automatically.",
      "### Decoration",
      "The built-in container has no decorator support. Scrutor's `Decorate<TService, TDecorator>()` replaces the existing registration so that resolving `IProductCatalog` returns a `CachedProductCatalog` wrapping the original `SqlProductCatalog`. It is the cleanest way to add caching, logging, metrics, retries or authorization checks around a service without modifying it. Decorators can be stacked, and the order of `Decorate` calls determines the nesting.",
      "### Costs and alternatives",
      "Scanning hides registrations: you cannot search for where a service is registered, and a type that accidentally matches the convention is registered too. Keep conventions few and simple, put them in one clearly named method, and cover them with a test. Scanning uses reflection at startup, which conflicts with trimming and Native AOT; source-generated alternatives such as **Injectio** produce explicit registration code at compile time from attributes."
    ],
    examples: [
      c`
builder.Services.Scan(scan => scan
    .FromAssemblyOf<PlaceOrderHandler>()
        .AddClasses(c => c.AssignableTo(typeof(ICommandHandler<,>)))   // every command handler
            .AsImplementedInterfaces()
            .WithScopedLifetime()
        .AddClasses(c => c.InNamespaces("Shop.Infrastructure.Repositories"))
            .AsMatchingInterface()                                       // OrderRepository -> IOrderRepository
            .WithScopedLifetime());
// A new handler or repository is registered as soon as it exists.
`,
      c`
builder.Services.AddScoped<IProductCatalog, SqlProductCatalog>();
builder.Services.Decorate<IProductCatalog, CachedProductCatalog>();   // resolving IProductCatalog now
                                                                      // returns Cached wrapping Sql
public sealed class CachedProductCatalog(IProductCatalog inner, HybridCache cache) : IProductCatalog
{
    public ValueTask<Product?> GetAsync(string sku, CancellationToken ct) =>
        cache.GetOrCreateAsync($"product:{sku}",
            async token => await inner.GetAsync(sku, token),
            cancellationToken: ct);
}
// Stack more: Decorate<IProductCatalog, LoggingProductCatalog>() wraps the cache in turn.
`,
      c`
// One documented convention in one place...
public static IServiceCollection AddApplicationHandlers(this IServiceCollection services) =>
    services.Scan(s => s.FromAssemblyOf<PlaceOrderHandler>()
        .AddClasses(c => c.AssignableTo(typeof(ICommandHandler<,>)))
        .AsImplementedInterfaces()
        .WithScopedLifetime());

// ...and a test that proves it registers what you expect
[Fact]
public void Every_command_handler_is_registered()
{
    var services = new ServiceCollection().AddApplicationHandlers();

    var handlers = typeof(PlaceOrderHandler).Assembly.GetTypes().Where(t =>
        t is { IsClass: true, IsAbstract: false } &&
        t.GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ICommandHandler<,>)));

    foreach (var handler in handlers)
        Assert.Contains(services, d => d.ImplementationType == handler);
}
`,
      c`
// Package Injectio: attributes on the classes, registration code generated at compile time
[RegisterScoped]
public sealed class SqlProductCatalog(ShopDb db) : IProductCatalog { /* ... */ }

[RegisterSingleton]
public sealed class CarrierRateCache : ICarrierRateCache { /* ... */ }

// Program.cs: the generated extension method is named after the assembly
builder.Services.AddShopInfrastructure();
// No reflection at startup: compatible with trimming and Native AOT, and the
// generated registrations are plain code you can read.
`
    ]
  },

  'result-libraries': {
    details: [
      "Many operations have expected unsuccessful outcomes: the order does not exist, the coupon has expired, the refund exceeds the amount paid. Throwing exceptions for these makes control flow hard to follow, is relatively expensive, and hides the possible outcomes from method signatures. Result types make the outcomes explicit: the method returns either a value or a description of why it could not produce one, and the compiler pushes callers to handle both.",
      "### The main libraries",
      "**ErrorOr** provides `ErrorOr<T>`, holding a value or a list of typed errors (`NotFound`, `Validation`, `Conflict`, `Unauthorized`, `Forbidden`, `Failure`, `Unexpected`) with codes and descriptions, plus `Match`, `Then` and `Else` helpers. **OneOf** offers general discriminated unions such as `OneOf<Order, NotFound, ValidationFailed>`, where every case is its own type and `Match` requires a handler for each. **FluentResults** provides `Result` and `Result<T>` with error and success reasons, metadata, merging and chaining.",
      "### Results versus exceptions",
      "Use results for outcomes that are part of the business process and that callers are expected to handle. Keep exceptions for bugs (null references, broken invariants) and infrastructure failures (database down, network timeout), which callers usually cannot handle locally and should flow to a global handler and the logs. Converting every exception into a result loses stack traces and hides real problems.",
      "### Mapping to HTTP",
      "Translate results into HTTP responses in exactly one place, for example an extension method that turns `NotFound` into 404, `Conflict` into 409 and validation errors into a 400 `ValidationProblem`, all as RFC 9457 ProblemDetails. Endpoints then stay one line long and the API reports errors consistently. Union types are being designed for C# itself, which may reduce the need for these libraries over time."
    ],
    examples: [
      c`
public async Task<ErrorOr<Order>> CancelAsync(int orderId, CancellationToken ct)
{
    var order = await db.Orders.FindAsync([orderId], ct);
    if (order is null)
        return Error.NotFound("Order.NotFound", $"Order {orderId} does not exist");
    if (order.Status == OrderStatus.Shipped)
        return Error.Conflict("Order.AlreadyShipped", "Shipped orders cannot be cancelled");

    order.Status = OrderStatus.Cancelled;
    await db.SaveChangesAsync(ct);
    return order;                                 // implicit conversion to ErrorOr<Order>
}

ErrorOr<Order> result = await orders.CancelAsync(1042, ct);
IResult response = result.Match(
    order => Results.Ok(order.ToDto()),
    errors => errors.ToProblem());                // see the HTTP mapping example below
`,
      c`
using OneOf;
using OneOf.Types;

public async Task<OneOf<Order, NotFound, ValidationFailed>> ApplyCouponAsync(int orderId, string code, CancellationToken ct)
{
    var order = await db.Orders.FindAsync([orderId], ct);
    if (order is null) return new NotFound();

    var coupon = await coupons.FindActiveAsync(code, ct);
    if (coupon is null) return new ValidationFailed("couponCode", "This coupon code is not valid");

    order.Apply(coupon);
    await db.SaveChangesAsync(ct);
    return order;
}

public sealed record ValidationFailed(string Field, string Message);

// Match forces a handler for every case: adding a case breaks every caller until handled
var result = await service.ApplyCouponAsync(1042, "SAVE10", ct);
return result.Match(
    order => Results.Ok(order.ToDto()),
    notFound => Results.NotFound(),
    invalid => Results.ValidationProblem(new Dictionary<string, string[]> { [invalid.Field] = [invalid.Message] }));
`,
      c`
using FluentResults;

public Result<Cart> CheckStock(Cart cart) =>
    cart.Lines.Where(l => stock.Available(l.Sku) < l.Quantity)
        .Select(l => new Error($"Only {stock.Available(l.Sku)} of {l.Sku} left").WithMetadata("Sku", l.Sku))
        .ToList() is { Count: > 0 } errors
            ? Result.Fail<Cart>(errors)
            : Result.Ok(cart);

// Chaining: each step runs only if the previous one succeeded
Result<Order> result = Result.Ok(cart)
    .Bind(CheckStock)
    .Bind(ApplyPromotions)
    .Bind(c => Result.Ok(Order.From(c)));

if (result.IsFailed)
    logger.LogInformation("Checkout refused: {Reasons}", string.Join("; ", result.Errors.Select(e => e.Message)));
`,
      c`
public async Task<ErrorOr<Refund>> RefundAsync(int orderId, decimal amount, CancellationToken ct)
{
    var order = await db.Orders.FindAsync([orderId], ct);

    // Expected business outcomes: results
    if (order is null)
        return Error.NotFound("Order.NotFound", $"Order {orderId} does not exist");
    if (amount > order.AmountPaid - order.AmountRefunded)
        return Error.Validation("Refund.TooLarge", "The refund exceeds the amount left to refund");

    // Infrastructure failure (payment provider unreachable): let it throw.
    // The global exception handler logs it with a stack trace and returns a 500.
    return await payments.RefundAsync(order.PaymentId, amount, ct);
}
`,
      c`
public static class ErrorOrHttpExtensions
{
    public static IResult ToProblem(this List<Error> errors)
    {
        if (errors.All(e => e.Type == ErrorType.Validation))
            return Results.ValidationProblem(errors
                .GroupBy(e => e.Code)
                .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray()));

        Error first = errors[0];
        int status = first.Type switch
        {
            ErrorType.NotFound => StatusCodes.Status404NotFound,
            ErrorType.Conflict => StatusCodes.Status409Conflict,
            ErrorType.Unauthorized => StatusCodes.Status401Unauthorized,
            ErrorType.Forbidden => StatusCodes.Status403Forbidden,
            _ => StatusCodes.Status500InternalServerError
        };
        return Results.Problem(title: first.Description, statusCode: status,
            extensions: new Dictionary<string, object?> { ["code"] = first.Code });
    }
}

// Every endpoint stays one line, and errors look the same across the whole API
app.MapPost("/api/orders/{id:int}/refunds", async (int id, RefundRequest req, RefundService refunds, CancellationToken ct) =>
    (await refunds.RefundAsync(id, req.Amount, ct)).Match(refund => Results.Ok(refund), errors => errors.ToProblem()));
`
    ]
  },

  'yarp': {
    details: [
      "YARP (Yet Another Reverse Proxy) is Microsoft's reverse proxy toolkit, built as a set of ASP.NET Core components. Microsoft uses it in front of many of its own services. Instead of configuring a separate product such as NGINX, you build a proxy as an ASP.NET Core application, configured through files or code and extended with C#.",
      "### Routes and clusters",
      "A **route** matches incoming requests by path, host, method, headers or query values and sends them to a **cluster**. A cluster is a set of destination addresses with a load-balancing policy (round robin, least requests, power of two choices, random), active health checks that probe an endpoint and passive health checks that react to failures, plus session affinity if needed. **Transforms** rewrite paths, add or remove headers and adjust forwarded information on the way in and out.",
      "### It is just ASP.NET Core",
      "Because the proxy runs inside the ASP.NET Core pipeline, everything the framework offers applies before requests are forwarded: authentication and authorization policies, rate limiting, output caching, CORS, request logging, OpenTelemetry. Routes can reference authorization and rate-limiting policies by name in configuration, and custom middleware can run inside the proxy pipeline.",
      "### Uses and configuration",
      "Typical uses are an API gateway in front of microservices, a backend-for-frontend that attaches tokens server-side, path-based routing of one public host to several internal services, and **strangler fig** migrations, where routes for rewritten features go to the new system while everything else still reaches the legacy one. Configuration can come from `appsettings.json` (reloaded automatically when the file changes), from code with the in-memory provider (updatable at run time), or from a custom provider fed by a service registry or database."
    ],
    examples: [
      { name: 'appsettings.json', lang: 'json', src: c`
{
  "ReverseProxy": {
    "Routes": {
      "orders": {
        "ClusterId": "orders",
        "Match": { "Path": "/api/orders/{**rest}" }
      },
      "catalog": {
        "ClusterId": "catalog",
        "Match": { "Path": "/api/products/{**rest}" }
      }
    },
    "Clusters": {
      "orders": {
        "LoadBalancingPolicy": "PowerOfTwoChoices",
        "HealthCheck": {
          "Active": { "Enabled": true, "Interval": "00:00:10", "Path": "/health/ready" }
        },
        "Destinations": {
          "orders-1": { "Address": "http://orders-1:8080" },
          "orders-2": { "Address": "http://orders-2:8080" }
        }
      },
      "catalog": {
        "Destinations": {
          "catalog-1": { "Address": "http://catalog:8080" }
        }
      }
    }
  }
}
` },
      c`
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddTransforms(t => t.AddRequestHeader("X-Gateway", "shop-gateway"));

builder.Services.AddRateLimiter(o => o.AddFixedWindowLimiter("per-client", w =>
{
    w.PermitLimit = 100;
    w.Window = TimeSpan.FromMinutes(1);
}));

var app = builder.Build();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapReverseProxy(proxy =>
{
    proxy.Use(async (context, next) =>           // your own middleware inside the proxy pipeline
    {
        context.Request.Headers.Remove("X-Internal-Debug");
        await next();
    });
})
.RequireAuthorization()                          // nobody reaches the services anonymously
.RequireRateLimiting("per-client");
`,
      { name: 'appsettings.json', lang: 'json', src: c`
{
  "ReverseProxy": {
    "Routes": {
      "new-checkout": {
        "ClusterId": "checkout-service",
        "Order": 1,
        "Match": { "Path": "/checkout/{**rest}" }
      },
      "new-account-pages": {
        "ClusterId": "account-service",
        "Order": 2,
        "Match": { "Path": "/account/{**rest}" }
      },
      "everything-else": {
        "ClusterId": "legacy-shop",
        "Order": 100,
        "Match": { "Path": "{**catch-all}" }
      }
    },
    "Clusters": {
      "checkout-service": { "Destinations": { "d1": { "Address": "http://checkout:8080" } } },
      "account-service": { "Destinations": { "d1": { "Address": "http://account:8080" } } },
      "legacy-shop": { "Destinations": { "d1": { "Address": "http://legacy-shop.internal" } } }
    }
  }
}
` },
      c`
builder.Services.AddReverseProxy().LoadFromMemory(
    [new RouteConfig { RouteId = "checkout", ClusterId = "checkout", Match = new RouteMatch { Path = "/checkout/{**rest}" } }],
    [Cluster("blue", "http://checkout-blue:8080")]);

// Blue/green switch at run time, without restarting the proxy
app.MapPost("/ops/checkout/switch-to-green", (InMemoryConfigProvider proxyConfig) =>
{
    proxyConfig.Update(proxyConfig.GetConfig().Routes, [Cluster("green", "http://checkout-green:8080")]);
    return Results.NoContent();
}).RequireAuthorization("OpsStaff");

static ClusterConfig Cluster(string name, string address) => new()
{
    ClusterId = "checkout",
    Destinations = new Dictionary<string, DestinationConfig> { [name] = new() { Address = address } }
};
// LoadFromConfig reloads by itself when appsettings.json changes.
`
    ]
  },

  'identity-libraries': {
    details: [
      "Authentication in modern applications is usually delegated to an identity provider that speaks **OpenID Connect** (for signing users in) and **OAuth 2.0** (for issuing access tokens to call APIs). ASP.NET Core includes the handlers to act as a client (`AddOpenIdConnect`) and as a protected API (`AddJwtBearer`). The identity provider itself is either a hosted service (Microsoft Entra ID, Auth0, Okta, Amazon Cognito), a product you run (Keycloak, Duende IdentityServer, OpenIddict), or ASP.NET Core Identity for simple local accounts.",
      "### Choosing the flow",
      "For anything with a user and a browser or mobile app, use the **Authorization Code flow with PKCE**: the user signs in at the identity provider, which redirects back with a short-lived code that the app exchanges for tokens, with PKCE preventing an intercepted code from being used. The older implicit flow and the resource owner password flow are deprecated. For service-to-service calls with no user involved, use **Client Credentials**: the service authenticates with its own credentials and receives a token scoped to what it may do.",
      "### Tokens in browsers",
      "Access and refresh tokens stored in `localStorage` or JavaScript memory can be stolen by any cross-site scripting flaw. The **backend-for-frontend (BFF)** pattern keeps tokens on the server: the browser holds only an HttpOnly, Secure, SameSite cookie, and the BFF attaches tokens when it forwards API calls. This is the current recommendation for single-page applications that talk to their own backend.",
      "### Validating tokens",
      "APIs validate incoming JWT access tokens with the standard JWT bearer handler, which checks the signature against keys published by the identity provider (rotated automatically), plus issuer, audience, expiry and not-before. Never decode a token's payload by hand and trust its claims: without signature validation anyone can forge them. Keep authorization decisions in policies based on validated claims and scopes."
    ],
    examples: [
      c`
// Web app with a user: Authorization Code + PKCE through OpenID Connect
builder.Services.AddAuthentication(o =>
{
    o.DefaultScheme = CookieAuthenticationDefaults.AuthenticationScheme;
    o.DefaultChallengeScheme = OpenIdConnectDefaults.AuthenticationScheme;
})
.AddCookie()
.AddOpenIdConnect(o =>
{
    o.Authority = "https://login.contoso.example";
    o.ClientId = "shop-web";
    o.ClientSecret = builder.Configuration["Auth:ClientSecret"];
    o.ResponseType = OpenIdConnectResponseType.Code;   // authorization code flow
    o.UsePkce = true;                                  // the default, shown for clarity
    o.SaveTokens = true;
    o.Scope.Add("orders.read");
});

// Worker calling another API with no user: Client Credentials (package Duende.IdentityModel)
TokenResponse token = await http.RequestClientCredentialsTokenAsync(new ClientCredentialsTokenRequest
{
    Address = "https://login.contoso.example/connect/token",
    ClientId = "shop-worker",
    ClientSecret = config["Auth:WorkerSecret"]!,
    Scope = "inventory.write"
}, ct);
// Cache it until it expires; Duende.AccessTokenManagement does this as an HttpClient handler.
`,
      c`
// BFF: the SPA only ever sees a cookie; tokens stay on the server
builder.Services.AddAuthentication(/* as above */)
    .AddCookie(o =>
    {
        o.Cookie.Name = "__Host-shop";               // __Host- prefix: Secure, Path=/, no Domain
        o.Cookie.HttpOnly = true;                    // scripts cannot read it, so XSS cannot steal it
        o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        o.Cookie.SameSite = SameSiteMode.Strict;
    });

// The BFF forwards /api calls (YARP) and attaches the user's access token server-side
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"))
    .AddTransforms(t => t.AddRequestTransform(async ctx =>
    {
        string? accessToken = await ctx.HttpContext.GetTokenAsync("access_token");
        ctx.ProxyRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
    }));

app.MapReverseProxy().RequireAuthorization();
// Anti-pattern: access and refresh tokens in localStorage, readable by any injected script.
`,
      c`
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(o =>
    {
        o.Authority = "https://login.contoso.example";   // signing keys come from its discovery document
        o.Audience = "shop-api";                          // reject tokens issued for other APIs
        o.MapInboundClaims = false;                       // keep "sub" and "scope" as issued
    });
// Checks signature, issuer, audience, expiry and not-before, and picks up rotated keys.

// Never do this: it reads claims WITHOUT checking the signature, so anyone can forge them
string payloadJson = Encoding.UTF8.GetString(Base64Url.DecodeFromChars(token.Split('.')[1]));
bool isAdmin = JsonNode.Parse(payloadJson)!["role"]?.GetValue<string>() == "admin";
`
    ]
  },

  'dotnet-ai': {
    details: [
      "Microsoft.Extensions.AI (MEAI) is a set of abstractions for working with AI models, designed like the rest of `Microsoft.Extensions`: `IChatClient` for chat and completion models, `IEmbeddingGenerator<TInput, TEmbedding>` for embeddings, plus `AIFunction` for tools. Provider packages implement these interfaces, so application code, middleware and tests are written once and work with whichever model provider you configure.",
      "### Chatting and streaming",
      "`GetResponseAsync` sends a list of `ChatMessage`s (system, user, assistant and tool messages) with optional `ChatOptions` such as temperature, maximum output tokens and tools, and returns a `ChatResponse` with the text, the messages produced, the finish reason and token usage. `GetStreamingResponseAsync` returns an `IAsyncEnumerable<ChatResponseUpdate>`, so tokens can be shown to the user as they arrive.",
      "### Middleware and tools",
      "`ChatClientBuilder` (or `AddChatClient` in DI) wraps a client in delegating middleware, the same idea as HTTP handlers. `UseFunctionInvocation()` runs tool calls automatically: when the model asks to call a function, the middleware invokes your C# method and sends the result back until the model produces an answer. `AIFunctionFactory.Create` turns a method or lambda into an `AIFunction`, generating the JSON schema from its parameters and `[Description]` attributes. `UseDistributedCache()` caches responses for identical requests, `UseOpenTelemetry()` emits traces and metrics using the GenAI semantic conventions, and `UseLogging()` logs calls.",
      "### Structured output and beyond",
      "`GetResponseAsync<T>()` asks the model for JSON matching a schema derived from `T` and deserializes it, which suits classification, extraction and any result your code acts on. For multi-step agents, tool orchestration and workflows, the **Microsoft Agent Framework** builds on these abstractions and succeeds Semantic Kernel and AutoGen. Treat AI features like any other integration: keep API keys in secret stores, review prompts like code, be careful what personal data reaches prompts and logs, and track token usage and cost per feature."
    ],
    examples: [
      c`
// Application code depends only on IChatClient; Program.cs decides which provider sits behind it
public sealed class ProductCopywriter(IChatClient chat)
{
    public async Task<string> DescribeAsync(Product p, CancellationToken ct)
    {
        ChatResponse response = await chat.GetResponseAsync(
            [new(ChatRole.System, "You write concise, factual product descriptions for an online coffee shop."),
             new(ChatRole.User, $"Product: {p.Name}. Origin: {p.Origin}. Roast: {p.Roast}. At most 60 words.")],
            new ChatOptions { MaxOutputTokens = 200 },
            ct);
        return response.Text;
    }

    public async IAsyncEnumerable<string> StreamAsync(Product p, [EnumeratorCancellation] CancellationToken ct = default)
    {
        await foreach (ChatResponseUpdate update in chat.GetStreamingResponseAsync($"Describe {p.Name} in 60 words.", cancellationToken: ct))
            yield return update.Text;        // show text to the user as it arrives
    }
}
`,
      c`
builder.Services.AddDistributedMemoryCache();   // Redis in production

builder.Services.AddChatClient(providerClient)   // any IChatClient implementation
    .UseDistributedCache()                       // identical requests are answered from the cache
    .UseFunctionInvocation()                     // runs the tool calls the model asks for
    .UseOpenTelemetry(sourceName: "Shop.AI")     // spans and token metrics (GenAI conventions)
    .UseLogging();

// Each Use wraps the next, like HTTP middleware; inject IChatClient wherever you need it.
`,
      c`
public sealed class OrderTools(ShopDb db)
{
    [Description("Gets the current status and tracking number of an order")]
    public async Task<OrderStatusInfo?> GetOrderStatusAsync(
        [Description("The order reference, for example ORD-1042")] string reference) =>
        await db.Orders
            .Where(o => o.Reference == reference)
            .Select(o => new OrderStatusInfo(o.Status.ToString(), o.TrackingNumber))
            .FirstOrDefaultAsync();
}

var options = new ChatOptions { Tools = [AIFunctionFactory.Create(orderTools.GetOrderStatusAsync)] };
ChatResponse reply = await chat.GetResponseAsync("Where is my order ORD-1042?", options, ct);

// With UseFunctionInvocation: the model requests GetOrderStatusAsync("ORD-1042"), the middleware
// calls your method, returns the result to the model, and the model writes the final answer.
// Check in your own code that the order belongs to the signed-in customer.
`,
      c`
public sealed record ReviewAnalysis(string Sentiment, string[] Topics, bool NeedsFollowUp);

ChatResponse<ReviewAnalysis> response = await chat.GetResponseAsync<ReviewAnalysis>(
    $"Analyse this product review. Topics are short nouns such as 'packaging' or 'taste'.\n\n{review.Text}",
    cancellationToken: ct);

ReviewAnalysis analysis = response.Result;     // deserialized from the model's JSON
if (analysis.NeedsFollowUp)
    await support.OpenTicketAsync(review.Id, analysis.Topics, ct);

// A JSON schema for ReviewAnalysis is sent with the request when the provider supports it.
`,
      c`
// API keys: user-secrets locally, a vault or environment variables in production, never in git
//   dotnet user-secrets set "AI:ApiKey" "<key>"
string apiKey = builder.Configuration["AI:ApiKey"]
    ?? throw new InvalidOperationException("AI:ApiKey is not configured");

// Prompts: versioned files that go through code review, like any other behaviour change
string systemPrompt = await File.ReadAllTextAsync("Prompts/support-assistant.v3.md", ct);

ChatResponse reply = await chat.GetResponseAsync(
    [new(ChatRole.System, systemPrompt), new(ChatRole.User, question)], cancellationToken: ct);

// Usage: tokens per feature, to watch cost and spot runaway loops
logger.LogInformation("Support assistant used {InputTokens} input and {OutputTokens} output tokens",
    reply.Usage?.InputTokenCount, reply.Usage?.OutputTokenCount);

// Agents with several steps, tools and hand-offs: Microsoft Agent Framework, built on IChatClient.
`
    ]
  },

  'utility-libraries': {
    details: [
      "Beyond frameworks, a handful of focused packages solve recurring problems well enough that rewriting them is rarely worthwhile. Knowing they exist saves hours and avoids subtle bugs, particularly with dates, file formats and console interfaces.",
      "### Text, time and data files",
      "**Humanizer** turns values into friendly text: '3 hours ago', 'in 2 days', pluralisation and singularisation, ordinal numbers ('1st'), and enum or PascalCase names into sentences. **NodaTime** models time correctly with separate types for instants, local dates and times, zoned date-times, periods and durations, plus the IANA time zone database; it prevents a whole class of bugs that `DateTime` invites, such as mixing local and UTC values or mishandling daylight saving changes. **CsvHelper** reads and writes CSV with class maps, type conversion, headers, quoting and culture handling. **ClosedXML** creates and edits Excel workbooks without Office installed.",
      "### Documents, images and consoles",
      "**QuestPDF** generates PDFs (invoices, reports, labels) with a fluent C# layout API and a live previewer. **ImageSharp** resizes, crops, converts and processes images in fully managed code across platforms. **Spectre.Console** produces rich console output: tables, trees, progress bars, colours and interactive prompts. **System.CommandLine** parses arguments, options and subcommands and generates help text. **Markdig** is a fast, extensible Markdown processor that follows CommonMark.",
      "### Check the licence",
      "Several popular packages have moved to commercial or revenue-based licences in recent years, including QuestPDF (free community licence below a revenue threshold) and ImageSharp (Six Labors split licence). Check the current licence and your organisation's eligibility when adding a dependency, and record it, for example with a licence-scanning step in CI."
    ]
  }
});
