DN.track({
  id: 'aspnetcore',
  title: 'ASP.NET Core',
  ns: 'AspNetCore',
  stage: 'Building applications',
  blurb: 'Hosting, dependency injection, configuration, middleware, Minimal APIs and controllers, security, caching, background work and real-time communication.',
  topics: [
    {
      id: 'hosting-program',
      title: 'Hosting and Program.cs',
      level: 1,
      tags: ['host', 'webapplication', 'startup'],
      summary: 'Every ASP.NET Core app starts in `Program.cs`: create a builder, register services, build the app, configure the middleware pipeline, and run.',
      points: [
        '`WebApplication.CreateBuilder(args)` sets up configuration, logging, DI and Kestrel with sensible defaults.',
        'Everything registered on `builder.Services` must happen before `builder.Build()`.',
        'After `Build()`, the order of `app.Use...` calls defines the middleware pipeline.',
        'The environment (`ASPNETCORE_ENVIRONMENT`: Development, Staging, Production) switches config files and features such as the developer exception page.',
        'The same Generic Host (`Host.CreateApplicationBuilder`) powers worker services and console apps.'
      ],
      code: [{ name: 'Program.cs', src: c`
var builder = WebApplication.CreateBuilder(args);

// 1. Services (DI container)
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.AddDbContext<ShopDb>(o => o.UseNpgsql(builder.Configuration.GetConnectionString("Shop")));
builder.Services.AddScoped<IOrderService, OrderService>();

var app = builder.Build();

// 2. Middleware pipeline (order matters)
if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.UseExceptionHandler();
app.UseHttpsRedirection();
app.UseAuthentication();
app.UseAuthorization();

// 3. Endpoints
app.MapGet("/health", () => Results.Ok("healthy"));
app.MapOrderEndpoints();

app.Run();
` }],
      qa: [['What is the difference between builder.Services and app.Use...?', 'builder.Services registers dependencies before the app is built; app.Use... adds middleware to the request pipeline after it is built.']],
      related: ['dependency-injection', 'middleware', 'configuration']
    },
    {
      id: 'dependency-injection',
      title: 'Dependency injection',
      level: 1,
      tags: ['di', 'ioc', 'lifetimes', 'keyed services'],
      summary: 'ASP.NET Core has a built-in DI container. You register services with a lifetime, and the container builds object graphs by injecting constructor dependencies.',
      points: [
        '**Transient**: new instance every time. **Scoped**: one per request (or scope). **Singleton**: one for the app lifetime.',
        '**Captive dependency**: a singleton holding a scoped service keeps it alive forever. Scope validation in Development throws when it detects this.',
        'Use `IServiceScopeFactory` to create scopes inside singletons and background services.',
        '**Keyed services** (.NET 8) register several implementations under keys: `[FromKeyedServices("sms")]`.',
        'Register open generics with `AddScoped(typeof(IRepository<>), typeof(EfRepository<>))`.'
      ],
      code: [{ src: c`
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddScoped<IOrderRepository, EfOrderRepository>();
builder.Services.AddTransient<IPriceCalculator, PriceCalculator>();
builder.Services.AddScoped(typeof(IRepository<>), typeof(EfRepository<>));

builder.Services.AddKeyedSingleton<INotifier, EmailNotifier>("email");
builder.Services.AddKeyedSingleton<INotifier, SmsNotifier>("sms");

public sealed class OrderService(
    IOrderRepository orders,
    [FromKeyedServices("email")] INotifier notifier,
    TimeProvider time)
{
    public async Task PlaceAsync(Order order, CancellationToken ct)
    {
        order.PlacedAt = time.GetUtcNow();
        await orders.AddAsync(order, ct);
        await notifier.NotifyAsync(order.CustomerId, "Order placed", ct);
    }
}

// In a singleton: create a scope for scoped services
public sealed class Nightly(IServiceScopeFactory scopes)
{
    public async Task RunAsync(CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var repo = scope.ServiceProvider.GetRequiredService<IOrderRepository>();
        await repo.ArchiveOldAsync(ct);
    }
}
` }],
      table: {
        title: 'Lifetime rules',
        head: ['Consumer', 'May depend on'],
        rows: [
          ['Singleton', 'Singleton only'],
          ['Scoped', 'Scoped, singleton'],
          ['Transient', 'Anything (but inherits the consumer lifetime in practice)']
        ]
      },
      qa: [
        ['What is a captive dependency?', 'A longer-lived service (such as a singleton) holding a shorter-lived one (scoped or transient), which then lives far longer than intended, for example a DbContext shared across requests.'],
        ['What lifetime should a DbContext have?', 'Scoped: one instance per request, which is what AddDbContext registers.']
      ],
      related: ['di-pattern', 'dip', 'options-pattern', 'service-locator']
    },
    {
      id: 'configuration',
      title: 'Configuration',
      level: 1,
      tags: ['appsettings', 'environment variables', 'user secrets'],
      summary: 'Configuration is a layered key-value system. Later providers override earlier ones: `appsettings.json`, then `appsettings.{Environment}.json`, user secrets (Development), environment variables, then command-line arguments.',
      points: [
        'Keys are hierarchical with `:` (or `__` in environment variables): `ConnectionStrings:Shop` or `ConnectionStrings__Shop`.',
        'Read values with `builder.Configuration["Key"]` or bind sections to typed classes (the options pattern).',
        'Keep secrets out of source control: user secrets locally, a vault or environment variables in production.',
        'Add providers such as Azure App Configuration or Key Vault with `builder.Configuration.Add...`.'
      ],
      code: [{ name: 'appsettings.json', lang: 'json', src: c`
{
  "ConnectionStrings": {
    "Shop": "Host=localhost;Database=shop;Username=app"
  },
  "Payments": {
    "Provider": "Stripe",
    "TimeoutSeconds": 10,
    "Retries": 3
  },
  "Logging": { "LogLevel": { "Default": "Information" } }
}
` }, { name: 'Program.cs', src: c`
string? conn = builder.Configuration.GetConnectionString("Shop");
int timeout = builder.Configuration.GetValue("Payments:TimeoutSeconds", defaultValue: 30);
var payments = builder.Configuration.GetSection("Payments").Get<PaymentOptions>();
` }, { name: 'Terminal', lang: 'sh', src: c`
dotnet user-secrets init
dotnet user-secrets set "Payments:ApiKey" "sk_test_123"

# Environment variables use double underscores
export Payments__TimeoutSeconds=5
` }],
      qa: [['How do you set the configuration key Payments:Retries with an environment variable?', 'Name the variable Payments__Retries; double underscores replace the colon separator.']],
      related: ['options-pattern', 'secrets-management']
    },
    {
      id: 'options-pattern',
      title: 'Options pattern',
      level: 2,
      tags: ['ioptions', 'validation', 'configuration'],
      summary: 'Bind configuration sections to strongly typed classes and inject them as `IOptions<T>`, `IOptionsSnapshot<T>` or `IOptionsMonitor<T>`. Validate at startup so bad config fails fast.',
      points: [
        '`IOptions<T>`: singleton, read once. `IOptionsSnapshot<T>`: scoped, re-read per request. `IOptionsMonitor<T>`: singleton with change notifications.',
        '`ValidateDataAnnotations()` plus `ValidateOnStart()` stops the app at startup if config is invalid.',
        'Implement `IValidateOptions<T>` (or use the source-generated `[OptionsValidator]`) for complex rules.',
        'Named options support several configurations of the same type.'
      ],
      code: [{ src: c`
public sealed class PaymentOptions
{
    public const string Section = "Payments";

    [Required] public string Provider { get; set; } = "";
    [Range(1, 60)] public int TimeoutSeconds { get; set; } = 10;
    [Range(0, 10)] public int Retries { get; set; } = 3;
}

builder.Services.AddOptions<PaymentOptions>()
    .BindConfiguration(PaymentOptions.Section)
    .ValidateDataAnnotations()
    .ValidateOnStart();                     // fail at startup, not on first use

public sealed class PaymentClient(IOptionsMonitor<PaymentOptions> options, HttpClient http)
{
    public Task ChargeAsync(decimal amount, CancellationToken ct)
    {
        var o = options.CurrentValue;        // picks up config reloads
        http.Timeout = TimeSpan.FromSeconds(o.TimeoutSeconds);
        return Task.CompletedTask;
    }
}
` }],
      qa: [['Which options interface reflects configuration changes in a singleton service?', 'IOptionsMonitor<T>, via CurrentValue and OnChange. IOptions<T> never changes and IOptionsSnapshot<T> is scoped.']],
      related: ['configuration', 'dependency-injection']
    },
    {
      id: 'logging',
      title: 'Logging',
      level: 1,
      tags: ['ilogger', 'structured logging', 'loggermessage'],
      summary: 'Inject `ILogger<T>` and log with message templates. Placeholders become structured properties that log stores can search and aggregate.',
      points: [
        'Use templates, not interpolation: `LogInformation("Order {OrderId} placed", id)` keeps `OrderId` as a field.',
        'Levels: Trace, Debug, Information, Warning, Error, Critical. Configure minimum levels per category in configuration.',
        'Pass exceptions as the first argument: `LogError(ex, "Payment failed for {OrderId}", id)`.',
        'Scopes (`BeginScope`) attach properties such as a correlation ID to every log in a block.',
        'The `[LoggerMessage]` source generator produces allocation-free, strongly typed log methods for hot paths.'
      ],
      code: [{ src: c`
public sealed partial class CheckoutService(ILogger<CheckoutService> logger)
{
    public async Task CheckoutAsync(Cart cart, CancellationToken ct)
    {
        using var _ = logger.BeginScope(new Dictionary<string, object> { ["CartId"] = cart.Id });

        logger.LogInformation("Checkout started with {ItemCount} items", cart.Items.Count);
        try
        {
            await ChargeAsync(cart, ct);
            OrderPaid(cart.Id, cart.Total);
        }
        catch (PaymentException ex)
        {
            logger.LogError(ex, "Payment failed for cart {CartId}", cart.Id);
            throw;
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Cart {CartId} paid {Amount}")]
    private partial void OrderPaid(Guid cartId, decimal amount);
}
` }],
      warn: 'Do not write `logger.LogInformation($"Order {id}")`. The interpolated string is built even when the level is disabled, and the value is lost as a structured property.',
      qa: [['Why use message templates instead of string interpolation in log calls?', 'Templates keep placeholders as named structured properties and avoid formatting when the level is disabled; interpolation produces a flat string every time.']],
      related: ['serilog', 'opentelemetry']
    },
    {
      id: 'middleware',
      title: 'Middleware pipeline',
      level: 2,
      tags: ['middleware', 'pipeline', 'request'],
      summary: 'Each request flows through a chain of middleware components. Each one can act before and after calling `next`, or short-circuit the pipeline by not calling it.',
      points: [
        'Order matters: exception handling first, then HTTPS redirection, static files, routing, CORS, authentication, authorization, then endpoints.',
        '`app.Use` adds middleware that can call next; `app.Run` is terminal; `app.Map` branches by path.',
        'Write reusable middleware as a class with `InvokeAsync(HttpContext)`; inject scoped services into `InvokeAsync`, not the constructor.',
        'This is the **Chain of Responsibility** pattern applied to HTTP.'
      ],
      code: [{ src: c`
public sealed class RequestTimingMiddleware(RequestDelegate next, ILogger<RequestTimingMiddleware> log)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var start = Stopwatch.GetTimestamp();
        context.Response.OnStarting(() =>
        {
            context.Response.Headers["X-Elapsed-Ms"] =
                Stopwatch.GetElapsedTime(start).TotalMilliseconds.ToString("F0");
            return Task.CompletedTask;
        });

        await next(context);                    // call the rest of the pipeline

        log.LogInformation("{Method} {Path} -> {Status} in {Elapsed}ms",
            context.Request.Method, context.Request.Path, context.Response.StatusCode,
            Stopwatch.GetElapsedTime(start).TotalMilliseconds);
    }
}

app.UseMiddleware<RequestTimingMiddleware>();

// Inline middleware that short-circuits
app.Use(async (ctx, next) =>
{
    if (ctx.Request.Headers.ContainsKey("X-Maintenance"))
    {
        ctx.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
        return;                                 // next is never called
    }
    await next(ctx);
});
` }],
      qa: [['Why must UseAuthentication come before UseAuthorization?', 'Authorization needs to know who the user is; authentication middleware populates HttpContext.User first.']],
      related: ['chain-of-responsibility', 'pipeline-pattern', 'filters']
    },
    {
      id: 'minimal-apis',
      title: 'Minimal APIs',
      level: 1,
      tags: ['minimal api', 'endpoints', 'typedresults'],
      summary: 'Minimal APIs map HTTP routes straight to lambdas or methods. Parameters bind from route, query, body and DI automatically, and `TypedResults` gives typed, documented responses.',
      points: [
        'Group related endpoints with `MapGroup("/orders")` and apply shared filters, auth or tags once.',
        'Return `TypedResults.Ok(x)` and declare `Results<Ok<T>, NotFound>` for compile-time-checked, OpenAPI-friendly results.',
        '.NET 10 adds built-in validation: call `builder.Services.AddValidation()` and data-annotation rules on parameters and bodies are enforced.',
        'Organise endpoints into extension methods per feature so `Program.cs` stays small.',
        'Minimal APIs are AOT-compatible and are the default choice for new APIs.'
      ],
      code: [{ src: c`
public static class OrderEndpoints
{
    public static IEndpointRouteBuilder MapOrderEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/orders").WithTags("Orders").RequireAuthorization();

        group.MapGet("/{id:guid}", GetById).WithName("GetOrder");
        group.MapPost("/", Create);
        return app;
    }

    static async Task<Results<Ok<OrderDto>, NotFound>> GetById(Guid id, IOrderService svc, CancellationToken ct) =>
        await svc.FindAsync(id, ct) is { } order
            ? TypedResults.Ok(order)
            : TypedResults.NotFound();

    static async Task<Created<OrderDto>> Create(CreateOrder body, IOrderService svc, CancellationToken ct)
    {
        var order = await svc.CreateAsync(body, ct);
        return TypedResults.Created($"/orders/{order.Id}", order);
    }
}

public record CreateOrder([Required] string CustomerId, [MinLength(1)] List<LineDto> Lines);

builder.Services.AddValidation();   // .NET 10: validates CreateOrder automatically
` }],
      qa: [['What advantage does Results<Ok<T>, NotFound> have over IResult?', 'The possible responses are part of the method signature, so they are checked at compile time and appear automatically in OpenAPI documentation.']],
      related: ['controllers', 'routing', 'openapi', 'vertical-slice-architecture']
    },
    {
      id: 'controllers',
      title: 'Controllers and model binding',
      level: 1,
      tags: ['mvc', 'controllers', 'model binding', 'validation'],
      summary: 'Controllers group actions in classes. `[ApiController]` adds automatic 400 responses for invalid models, binding source inference and ProblemDetails errors.',
      points: [
        'Inherit `ControllerBase` for APIs (no view support). Route with `[Route("api/[controller]")]` and `[HttpGet("{id}")]`.',
        'Binding sources: `[FromRoute]`, `[FromQuery]`, `[FromBody]`, `[FromHeader]`, `[FromServices]`, `[FromForm]`.',
        'Return `ActionResult<T>` so you can return either a value or a status result.',
        'Data annotations (`[Required]`, `[Range]`, `[EmailAddress]`) validate input; FluentValidation is a popular alternative.',
        'Controllers suit large APIs that benefit from filters and conventions; Minimal APIs are lighter.'
      ],
      code: [{ src: c`
[ApiController]
[Route("api/[controller]")]
public sealed class ProductsController(IProductService products) : ControllerBase
{
    [HttpGet("{id:int}")]
    [ProducesResponseType<ProductDto>(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ProductDto>> Get(int id, CancellationToken ct)
    {
        var product = await products.FindAsync(id, ct);
        return product is null ? NotFound() : product;
    }

    [HttpGet]
    public Task<PagedResult<ProductDto>> Search([FromQuery] string? q, [FromQuery] int page = 1, CancellationToken ct = default) =>
        products.SearchAsync(q, page, ct);

    [HttpPost]
    public async Task<ActionResult<ProductDto>> Create(CreateProductRequest request, CancellationToken ct)
    {
        var created = await products.CreateAsync(request, ct);
        return CreatedAtAction(nameof(Get), new { id = created.Id }, created);
    }
}

public sealed record CreateProductRequest(
    [Required, StringLength(100)] string Name,
    [Range(0.01, 100_000)] decimal Price);
` }],
      qa: [['What does the [ApiController] attribute add?', 'Attribute routing requirement, automatic 400 ProblemDetails responses for invalid model state, binding source inference (complex types from body), and ProblemDetails for error status codes.']],
      related: ['minimal-apis', 'filters', 'fluentvalidation']
    },
    {
      id: 'routing',
      title: 'Routing',
      level: 2,
      tags: ['routing', 'route templates', 'constraints'],
      summary: 'Endpoint routing matches the request path and method to an endpoint, extracts route values, and lets middleware see which endpoint was selected before it runs.',
      points: [
        'Templates: `/orders/{id:guid}`, optional `{page?}`, defaults `{lang=en}`, catch-all `{*path}`.',
        'Constraints (`int`, `guid`, `min(1)`, `regex(...)`) disambiguate routes; do not use them for input validation.',
        'Generate URLs with `LinkGenerator` or named routes instead of string concatenation.',
        'Endpoint metadata (auth policies, CORS, rate limits) is read by middleware between `UseRouting` and the endpoint.'
      ],
      code: [{ src: c`
app.MapGet("/products/{id:int:min(1)}", (int id) => $"Product {id}");
app.MapGet("/blog/{year:int}/{slug}", (int year, string slug) => $"{year}/{slug}");
app.MapGet("/files/{*path}", (string path) => $"File: {path}");
app.MapGet("/search", (string? q, int page = 1) => $"q={q}, page={page}");   // query string

app.MapGet("/orders/{id:guid}", (Guid id) => id).WithName("GetOrderById");

app.MapPost("/orders", (LinkGenerator links, HttpContext ctx) =>
{
    var id = Guid.NewGuid();
    var url = links.GetUriByName(ctx, "GetOrderById", new { id });
    return Results.Created(url, new { id });
});
` }],
      qa: [['Should route constraints be used for validation?', 'No. They decide which endpoint matches; a failed constraint returns 404 rather than a helpful 400. Validate input inside the endpoint.']],
      related: ['minimal-apis', 'controllers']
    },
    {
      id: 'filters',
      title: 'Filters and endpoint filters',
      level: 2,
      tags: ['filters', 'cross-cutting', 'mvc'],
      summary: 'Filters run code around action or endpoint execution with access to arguments and results. They handle cross-cutting concerns like validation, auditing and caching that are specific to endpoints.',
      points: [
        'MVC filter types run in order: authorization, resource, action, exception, result.',
        'Minimal APIs use `IEndpointFilter` via `.AddEndpointFilter<T>()`.',
        'Middleware sees every request; filters see only matched endpoints and their typed arguments.',
        'Register globally, per controller or per action, and use DI-enabled filters with `[ServiceFilter]` or `[TypeFilter]`.'
      ],
      code: [{ src: c`
public sealed class ValidationFilter<T>(IValidator<T> validator) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext ctx, EndpointFilterDelegate next)
    {
        var arg = ctx.Arguments.OfType<T>().FirstOrDefault();
        if (arg is null) return await next(ctx);

        var result = await validator.ValidateAsync(arg);
        return result.IsValid
            ? await next(ctx)
            : TypedResults.ValidationProblem(result.ToDictionary());
    }
}

app.MapPost("/customers", (CreateCustomer cmd, ICustomerService svc) => svc.CreateAsync(cmd))
   .AddEndpointFilter<ValidationFilter<CreateCustomer>>();

// MVC action filter
public sealed class AuditAttribute : ActionFilterAttribute
{
    public override void OnActionExecuted(ActionExecutedContext context)
    {
        var user = context.HttpContext.User.Identity?.Name ?? "anonymous";
        Console.WriteLine($"{user} ran {context.ActionDescriptor.DisplayName}");
    }
}
` }],
      qa: [['When would you choose a filter over middleware?', 'When the logic needs endpoint-specific context such as bound arguments, action metadata or the result object, or should apply only to some endpoints.']],
      related: ['middleware', 'decorator', 'fluentvalidation']
    },
    {
      id: 'error-handling',
      title: 'Error handling and ProblemDetails',
      level: 2,
      tags: ['problemdetails', 'iexceptionhandler', 'errors'],
      summary: 'Return errors in the RFC 9457 **Problem Details** format so clients get a consistent JSON shape. Centralise exception handling with `UseExceptionHandler` and `IExceptionHandler`.',
      points: [
        '`builder.Services.AddProblemDetails()` turns empty error responses into ProblemDetails JSON.',
        'Implement `IExceptionHandler` (.NET 8) to map known exceptions to status codes in one place.',
        'Never leak stack traces or internal messages in production responses; log them instead.',
        'Include a `traceId` so support can correlate a client error with logs.',
        'Prefer returning results for expected failures (validation, not found) instead of throwing.'
      ],
      code: [{ src: c`
public sealed class DomainExceptionHandler(IProblemDetailsService problems, ILogger<DomainExceptionHandler> log)
    : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext ctx, Exception ex, CancellationToken ct)
    {
        var (status, title) = ex switch
        {
            NotFoundException       => (StatusCodes.Status404NotFound, "Resource not found"),
            ConcurrencyException    => (StatusCodes.Status409Conflict, "The resource was changed by someone else"),
            BusinessRuleException b => (StatusCodes.Status422UnprocessableEntity, b.Message),
            _                       => (0, "")
        };
        if (status == 0) return false;          // let the next handler deal with it

        log.LogWarning(ex, "Handled {ExceptionType}", ex.GetType().Name);
        ctx.Response.StatusCode = status;
        return await problems.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = ctx,
            ProblemDetails = { Status = status, Title = title },
            Exception = ex
        });
    }
}

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<DomainExceptionHandler>();
app.UseExceptionHandler();
` }, { name: 'Response', lang: 'json', src: c`
{
  "type": "https://tools.ietf.org/html/rfc9110#section-15.5.5",
  "title": "Resource not found",
  "status": 404,
  "traceId": "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01"
}
` }],
      qa: [['What does IExceptionHandler.TryHandleAsync returning false mean?', 'The handler did not handle the exception, so the next registered handler (or the default behaviour) runs.']],
      related: ['exceptions', 'result-pattern', 'middleware']
    },
    {
      id: 'authentication',
      title: 'Authentication and JWT',
      level: 2,
      tags: ['auth', 'jwt', 'cookies', 'oidc'],
      summary: 'Authentication establishes who the caller is and fills `HttpContext.User` with claims. APIs usually validate JWT bearer tokens issued by an identity provider; web apps use cookies with OpenID Connect.',
      points: [
        'Prefer an identity provider (Entra ID, Auth0, Keycloak, Duende IdentityServer, OpenIddict) over hand-rolled login.',
        'JWT validation checks signature, issuer, audience and lifetime. Set `Authority` and `Audience` and let metadata discovery fetch signing keys.',
        'Access tokens are short-lived; refresh tokens or the provider session renew them.',
        'Browser apps should not keep tokens in localStorage; the Backend-for-Frontend pattern keeps them on the server.',
        'ASP.NET Core Identity provides user stores, password hashing, 2FA and, since .NET 8, API endpoints with `MapIdentityApi`.'
      ],
      code: [{ src: c`
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = "https://login.example.com/";
        options.Audience = "shop-api";
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
    });
builder.Services.AddAuthorization();

app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/me", (ClaimsPrincipal user) => new
{
    Id = user.FindFirstValue(ClaimTypes.NameIdentifier),
    Email = user.FindFirstValue(ClaimTypes.Email)
}).RequireAuthorization();
` }],
      qa: [['Which JWT properties must an API validate?', 'The signature (signing key), issuer, audience and expiry (lifetime), at minimum.']],
      related: ['authorization', 'backend-for-frontend', 'identity-libraries']
    },
    {
      id: 'authorization',
      title: 'Authorization policies',
      level: 2,
      tags: ['authorization', 'policies', 'claims'],
      summary: 'Authorization decides what an authenticated user may do. Policies combine requirements (roles, claims, custom logic) and are applied to endpoints by name.',
      points: [
        'Prefer policies over scattered role checks: `RequireAuthorization("CanRefund")`.',
        'Custom requirements implement `IAuthorizationRequirement` with an `AuthorizationHandler<T>`.',
        '**Resource-based** authorization checks against a specific object (is this user the order owner?) via `IAuthorizationService`.',
        'Set a fallback policy so every endpoint requires authentication unless marked `AllowAnonymous`.'
      ],
      code: [{ src: c`
builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
    .AddPolicy("CanRefund", p => p.RequireRole("support", "admin"))
    .AddPolicy("SameCustomer", p => p.AddRequirements(new SameCustomerRequirement()));

builder.Services.AddSingleton<IAuthorizationHandler, SameCustomerHandler>();

public sealed class SameCustomerRequirement : IAuthorizationRequirement;

public sealed class SameCustomerHandler : AuthorizationHandler<SameCustomerRequirement, Order>
{
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext ctx, SameCustomerRequirement req, Order order)
    {
        if (ctx.User.FindFirstValue("customer_id") == order.CustomerId) ctx.Succeed(req);
        return Task.CompletedTask;
    }
}

app.MapGet("/orders/{id:guid}", async (Guid id, IOrderService svc, IAuthorizationService auth, ClaimsPrincipal user) =>
{
    var order = await svc.FindAsync(id);
    if (order is null) return Results.NotFound();
    var result = await auth.AuthorizeAsync(user, order, "SameCustomer");
    return result.Succeeded ? Results.Ok(order) : Results.Forbid();
});

app.MapPost("/refunds", () => Results.Ok()).RequireAuthorization("CanRefund");
` }],
      qa: [['What is resource-based authorization?', 'Checking a permission against a specific resource instance (for example the order being viewed), using IAuthorizationService with the resource as input.']],
      related: ['authentication', 'owasp-aspnet']
    },
    {
      id: 'cors',
      title: 'CORS',
      level: 1,
      tags: ['cors', 'browser', 'security'],
      summary: 'Browsers block JavaScript from reading responses from another origin unless the server allows it with CORS headers. CORS relaxes the same-origin policy; it does not protect your API from non-browser clients.',
      points: [
        'Name explicit origins; avoid `AllowAnyOrigin` in production, and it cannot be combined with credentials.',
        'Preflight `OPTIONS` requests happen for non-simple requests (custom headers, JSON content type, PUT and DELETE).',
        'Place `UseCors` after routing and before authorization.',
        'If the frontend and API share an origin (or use a reverse proxy), you do not need CORS at all.'
      ],
      code: [{ src: c`
builder.Services.AddCors(o => o.AddPolicy("web", p => p
    .WithOrigins("https://shop.example.com", "http://localhost:5173")
    .WithMethods("GET", "POST", "PUT", "DELETE")
    .WithHeaders("Content-Type", "Authorization")
    .AllowCredentials()));

app.UseCors("web");
` }],
      qa: [['Does CORS protect an API from malicious servers or curl?', 'No. CORS is enforced by browsers only; other clients ignore it. Use authentication and authorization for protection.']],
      related: ['owasp-aspnet', 'middleware']
    },
    {
      id: 'rate-limiting',
      title: 'Rate limiting',
      level: 2,
      tags: ['rate limiting', 'throttling', 'resilience'],
      summary: 'The built-in rate limiter middleware rejects or queues requests above a limit, protecting your service from abuse and overload.',
      points: [
        'Algorithms: **fixed window**, **sliding window**, **token bucket** (allows bursts) and **concurrency** limiters.',
        'Partition limits per user, API key or IP with `RateLimitPartition`.',
        'Return 429 Too Many Requests and a `Retry-After` header.',
        'With several instances, each enforces its own limit; global quotas need a gateway or distributed store.'
      ],
      code: [{ src: c`
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    options.AddPolicy("per-user", ctx => RateLimitPartition.GetTokenBucketLimiter(
        partitionKey: ctx.User.Identity?.Name ?? ctx.Connection.RemoteIpAddress?.ToString() ?? "anon",
        factory: _ => new TokenBucketRateLimiterOptions
        {
            TokenLimit = 20,
            TokensPerPeriod = 10,
            ReplenishmentPeriod = TimeSpan.FromSeconds(1),
            QueueLimit = 0
        }));

    options.AddConcurrencyLimiter("reports", o => { o.PermitLimit = 4; o.QueueLimit = 10; });
});

app.UseRateLimiter();
app.MapGet("/search", Search).RequireRateLimiting("per-user");
app.MapGet("/reports/{id}", BuildReport).RequireRateLimiting("reports");
` }],
      qa: [['Which rate-limiting algorithm allows short bursts while enforcing an average rate?', 'Token bucket: tokens accumulate up to a limit, so a burst can spend saved tokens, while refill rate caps the average.']],
      related: ['api-gateway', 'bulkhead']
    },
    {
      id: 'web-caching',
      title: 'Output caching and HybridCache',
      level: 2,
      tags: ['caching', 'output cache', 'hybridcache'],
      summary: 'Cache at the right layer: **output caching** stores whole HTTP responses on the server, **HybridCache** caches data in memory plus a distributed store with stampede protection, and HTTP cache headers let browsers and CDNs help.',
      points: [
        'Output caching (`AddOutputCache`, `.CacheOutput()`) supports tags for targeted eviction: `EvictByTagAsync("products")`.',
        '`HybridCache` (.NET 9, Microsoft.Extensions.Caching.Hybrid) combines L1 memory and L2 distributed cache and ensures only one caller rebuilds a missing entry.',
        'Response caching middleware follows HTTP cache headers; it is mostly superseded by output caching for server-side use.',
        'Cache keys must include everything that changes the result: user, tenant, culture, query.'
      ],
      code: [{ src: c`
builder.Services.AddOutputCache(o => o.AddPolicy("products", p => p.Expire(TimeSpan.FromMinutes(5)).Tag("products")));
builder.Services.AddHybridCache();
app.UseOutputCache();

app.MapGet("/products", (IProductService svc) => svc.ListAsync()).CacheOutput("products");
app.MapPost("/products", async (Product p, IProductService svc, IOutputCacheStore cache, CancellationToken ct) =>
{
    await svc.AddAsync(p, ct);
    await cache.EvictByTagAsync("products", ct);
    return Results.Created($"/products/{p.Id}", p);
});

public sealed class PriceService(HybridCache cache, IPriceApi api)
{
    public ValueTask<decimal> GetAsync(string sku, CancellationToken ct) =>
        cache.GetOrCreateAsync(
            $"price:{sku}",
            async token => await api.FetchAsync(sku, token),     // runs once per key, even under load
            new HybridCacheEntryOptions { Expiration = TimeSpan.FromMinutes(10) },
            cancellationToken: ct);
}
` }],
      qa: [['What is a cache stampede and how does HybridCache help?', 'Many concurrent requests miss the same key and all rebuild it at once, hammering the backend. HybridCache coalesces them so one caller rebuilds while others wait for that result.']],
      related: ['memory-caching', 'cache-aside', 'redis-cache']
    },
    {
      id: 'health-checks',
      title: 'Health checks',
      level: 1,
      tags: ['health', 'kubernetes', 'monitoring'],
      summary: 'Health endpoints tell load balancers and orchestrators whether an instance is alive and ready for traffic. Register checks for dependencies and map separate liveness and readiness endpoints.',
      points: [
        '**Liveness**: is the process working at all? Keep it cheap; failing restarts the container.',
        '**Readiness**: can it serve traffic now (database reachable, warm-up done)? Failing removes it from the load balancer.',
        'Community packages (AspNetCore.HealthChecks.*) provide checks for SQL Server, PostgreSQL, Redis, RabbitMQ and more.',
        'Do not expose detailed health output publicly; it can reveal infrastructure.'
      ],
      code: [{ src: c`
builder.Services.AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddNpgSql(builder.Configuration.GetConnectionString("Shop")!, tags: ["ready"])
    .AddCheck<PaymentGatewayHealthCheck>("payments", tags: ["ready"]);

app.MapHealthChecks("/health/live", new() { Predicate = r => r.Tags.Contains("live") });
app.MapHealthChecks("/health/ready", new() { Predicate = r => r.Tags.Contains("ready") });

public sealed class PaymentGatewayHealthCheck(IPaymentClient client) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext ctx, CancellationToken ct = default) =>
        await client.PingAsync(ct)
            ? HealthCheckResult.Healthy()
            : HealthCheckResult.Degraded("Payment gateway slow or unreachable");
}
` }],
      qa: [['Why should a liveness check not test the database?', 'If the database goes down, every instance would fail liveness and be restarted in a loop, which does not fix the database. Dependencies belong in readiness.']],
      related: ['docker', 'aspire', 'circuit-breaker']
    },
    {
      id: 'background-services',
      title: 'Background services',
      level: 2,
      tags: ['hostedservice', 'backgroundservice', 'workers'],
      summary: '`BackgroundService` runs long-lived work inside the host: queue consumers, polling loops and scheduled jobs. The host starts it, passes a stopping token, and waits for it on shutdown.',
      points: [
        'Override `ExecuteAsync(CancellationToken stoppingToken)` and loop until cancellation.',
        'Hosted services are singletons. Create a scope per unit of work to use scoped services like `DbContext`.',
        'Catch exceptions inside the loop. Since .NET 6 an unhandled exception stops the host by default.',
        'Graceful shutdown: honour the token and finish in-flight work within `HostOptions.ShutdownTimeout`.',
        'For persistent, retryable or scheduled jobs across instances, use Hangfire, Quartz.NET or a message broker.'
      ],
      code: [{ src: c`
public sealed class OutboxPublisher(IServiceScopeFactory scopes, ILogger<OutboxPublisher> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var publisher = scope.ServiceProvider.GetRequiredService<IOutboxProcessor>();
                int sent = await publisher.PublishPendingAsync(batchSize: 50, stoppingToken);
                if (sent == 0) await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception ex)
            {
                log.LogError(ex, "Outbox publishing failed; retrying");
                await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
            }
        }
    }
}

builder.Services.AddHostedService<OutboxPublisher>();
` }],
      qa: [['How do you use a scoped DbContext from a BackgroundService?', 'Inject IServiceScopeFactory, create a scope per unit of work, and resolve the DbContext from that scope.']],
      related: ['channels', 'timers', 'outbox', 'background-jobs']
    },
    {
      id: 'httpclient-factory',
      title: 'HttpClient and IHttpClientFactory',
      level: 2,
      tags: ['httpclient', 'typed clients', 'resilience'],
      summary: '`IHttpClientFactory` manages handler lifetimes (avoiding socket exhaustion and stale DNS) and lets you configure named or typed clients with base addresses, headers and resilience in one place.',
      points: [
        'Creating and disposing `HttpClient` per request exhausts sockets; a single static client never refreshes DNS. The factory solves both.',
        '**Typed clients** wrap an `HttpClient` in a class with domain methods.',
        '`AddStandardResilienceHandler()` (Microsoft.Extensions.Http.Resilience) adds retry, circuit breaker, timeouts and rate limiting.',
        '`DelegatingHandler`s add cross-cutting behaviour such as auth headers or logging.',
        'Use `GetFromJsonAsync` and `PostAsJsonAsync` from System.Net.Http.Json.'
      ],
      code: [{ src: c`
builder.Services.AddTransient<ApiKeyHandler>();
builder.Services.AddHttpClient<GitHubClient>(client =>
    {
        client.BaseAddress = new Uri("https://api.github.com/");
        client.DefaultRequestHeaders.UserAgent.ParseAdd("field-guide-sample");
    })
    .AddHttpMessageHandler<ApiKeyHandler>()
    .AddStandardResilienceHandler();          // retry + circuit breaker + timeouts

public sealed class GitHubClient(HttpClient http)
{
    public Task<Repo?> GetRepoAsync(string owner, string name, CancellationToken ct) =>
        http.GetFromJsonAsync<Repo>($"repos/{owner}/{name}", ct);
}

public sealed class ApiKeyHandler(IConfiguration config) : DelegatingHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        request.Headers.Authorization = new("Bearer", config["GitHub:Token"]);
        return base.SendAsync(request, ct);
    }
}

public record Repo(string Name, int StargazersCount);
` }],
      qa: [['What two problems does IHttpClientFactory solve?', 'Socket exhaustion from creating and disposing many HttpClients, and stale DNS from one long-lived client, by pooling and rotating message handlers.']],
      related: ['polly-resilience', 'refit', 'retry-backoff', 'idisposable']
    },
    {
      id: 'openapi',
      title: 'OpenAPI documentation',
      level: 1,
      tags: ['openapi', 'swagger', 'scalar'],
      summary: 'ASP.NET Core generates OpenAPI documents with the built-in `Microsoft.AspNetCore.OpenApi` package (.NET 9+). Pair it with a UI such as Scalar or Swagger UI, and generate typed clients from the spec.',
      points: [
        'Swashbuckle was removed from the templates in .NET 9; `AddOpenApi()` and `MapOpenApi()` are the built-in replacement.',
        '.NET 10 generates OpenAPI 3.1 by default.',
        'Describe endpoints with `.WithSummary()`, `.WithDescription()`, `.Produces<T>()` and XML comments.',
        'Document transformers add security schemes, servers or global headers.',
        'Generate clients with NSwag, Kiota or openapi-generator, and publish the document at build time with `Microsoft.Extensions.ApiDescription.Server`.'
      ],
      code: [{ src: c`
builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer((doc, ctx, ct) =>
    {
        doc.Info.Title = "Shop API";
        doc.Info.Version = "v1";
        return Task.CompletedTask;
    });
});

var app = builder.Build();
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();                    // /openapi/v1.json
    app.MapScalarApiReference();         // Scalar.AspNetCore: interactive docs at /scalar
}

app.MapGet("/products/{id:int}", GetProduct)
   .WithSummary("Get a product by ID")
   .Produces<ProductDto>()
   .ProducesProblem(StatusCodes.Status404NotFound);
` }],
      qa: [['Which package replaced Swashbuckle in the ASP.NET Core templates?', 'Microsoft.AspNetCore.OpenApi, with AddOpenApi and MapOpenApi, starting in .NET 9.']],
      related: ['minimal-apis', 'api-versioning']
    },
    {
      id: 'api-versioning',
      title: 'API versioning',
      level: 2,
      tags: ['versioning', 'breaking changes'],
      summary: 'Version an API when you must make breaking changes while existing clients still depend on the old contract. The `Asp.Versioning` packages support URL segment, query string, header and media-type versioning.',
      points: [
        'Additive changes (new optional fields, new endpoints) do not need a new version.',
        'URL segments (`/v2/orders`) are explicit and cache-friendly; headers keep URLs stable.',
        'Report supported and deprecated versions in response headers and the OpenAPI docs.',
        'Plan deprecation: announce, monitor usage of old versions, then remove.'
      ],
      code: [{ src: c`
builder.Services.AddApiVersioning(o =>
{
    o.DefaultApiVersion = new ApiVersion(1);
    o.ReportApiVersions = true;
    o.ApiVersionReader = new UrlSegmentApiVersionReader();
});

var versions = app.NewApiVersionSet()
    .HasApiVersion(new ApiVersion(1))
    .HasApiVersion(new ApiVersion(2))
    .Build();

var orders = app.MapGroup("/v{version:apiVersion}/orders").WithApiVersionSet(versions);
orders.MapGet("/{id:guid}", GetOrderV1).MapToApiVersion(1);
orders.MapGet("/{id:guid}", GetOrderV2).MapToApiVersion(2);
` }],
      qa: [['Which kinds of API change do not require a new version?', 'Additive, backwards-compatible changes such as new endpoints or new optional response fields that clients can ignore.']],
      related: ['openapi', 'strangler-fig']
    },
    {
      id: 'signalr',
      title: 'SignalR',
      level: 2,
      tags: ['signalr', 'websockets', 'real-time'],
      summary: 'SignalR adds real-time, two-way communication between server and clients. It picks the best transport (WebSockets, then Server-Sent Events, then long polling) and handles connections, groups and reconnects.',
      points: [
        'A **hub** exposes methods clients can call; the server calls client methods through `Clients.All`, `Clients.Group(...)` or `Clients.User(...)`.',
        'Strongly typed hubs (`Hub<IChatClient>`) remove magic strings.',
        'Push from outside a hub (a background service or controller) with `IHubContext<THub>`.',
        'Scale out across servers with a backplane (Redis) or Azure SignalR Service.'
      ],
      code: [{ src: c`
public interface IOrderClient
{
    Task StatusChanged(Guid orderId, string status);
}

public sealed class OrderHub : Hub<IOrderClient>
{
    public Task Watch(Guid orderId) => Groups.AddToGroupAsync(Context.ConnectionId, $"order-{orderId}");
}

builder.Services.AddSignalR();
app.MapHub<OrderHub>("/hubs/orders");

// Push from anywhere in the app
public sealed class OrderStatusNotifier(IHubContext<OrderHub, IOrderClient> hub)
{
    public Task NotifyAsync(Guid orderId, string status) =>
        hub.Clients.Group($"order-{orderId}").StatusChanged(orderId, status);
}
` }],
      qa: [['How do you send a SignalR message from a background service?', 'Inject IHubContext<THub> (or the strongly typed version) and call Clients.All, Group or User from it.']],
      related: ['observer', 'pub-sub', 'blazor']
    },
    {
      id: 'grpc',
      title: 'gRPC',
      level: 3,
      tags: ['grpc', 'protobuf', 'http2', 'rpc'],
      summary: 'gRPC is a contract-first RPC framework using Protocol Buffers over HTTP/2. It is compact, fast and strongly typed, which makes it a good fit for service-to-service calls and streaming.',
      points: [
        'Define services and messages in `.proto` files; the Grpc.Tools package generates C# server bases and clients.',
        'Supports unary calls and client, server and bidirectional streaming.',
        'Browsers cannot call gRPC directly; use gRPC-Web or JSON transcoding for public APIs.',
        'Deadlines and cancellation propagate across calls. Always set a deadline.',
        'Register clients with `AddGrpcClient<T>` to get `IHttpClientFactory` integration.'
      ],
      code: [{ name: 'inventory.proto', lang: 'text', src: c`
syntax = "proto3";
option csharp_namespace = "Shop.Inventory";

service Inventory {
  rpc GetStock (StockRequest) returns (StockReply);
  rpc WatchStock (StockRequest) returns (stream StockReply);
}

message StockRequest { string sku = 1; }
message StockReply   { string sku = 1; int32 quantity = 2; }
` }, { name: 'InventoryService.cs', src: c`
public sealed class InventoryService(IStockRepository stock) : Inventory.InventoryBase
{
    public override async Task<StockReply> GetStock(StockRequest request, ServerCallContext context) =>
        new() { Sku = request.Sku, Quantity = await stock.GetAsync(request.Sku, context.CancellationToken) };

    public override async Task WatchStock(StockRequest request, IServerStreamWriter<StockReply> stream, ServerCallContext context)
    {
        await foreach (var qty in stock.WatchAsync(request.Sku, context.CancellationToken))
            await stream.WriteAsync(new StockReply { Sku = request.Sku, Quantity = qty });
    }
}

builder.Services.AddGrpc();
app.MapGrpcService<InventoryService>();

// Client side
builder.Services.AddGrpcClient<Inventory.InventoryClient>(o => o.Address = new Uri("https://inventory"));
` }],
      qa: [['Why can browsers not call standard gRPC services directly?', 'Browser APIs do not expose the HTTP/2 framing and trailers gRPC needs; gRPC-Web or JSON transcoding bridge the gap.']],
      related: ['signalr', 'api-gateway']
    },
    {
      id: 'blazor',
      title: 'Blazor',
      level: 2,
      tags: ['blazor', 'razor components', 'webassembly'],
      summary: 'Blazor builds interactive web UIs with C# and Razor components instead of JavaScript. Since .NET 8, one app can mix render modes per component.',
      points: [
        '**Static SSR**: rendered on the server as plain HTML, no interactivity. Fast and SEO-friendly.',
        '**Interactive Server**: UI events travel over a SignalR circuit; the component runs on the server.',
        '**Interactive WebAssembly**: the .NET runtime and your code run in the browser.',
        '**Interactive Auto**: starts on the server, switches to WebAssembly once downloaded.',
        'Components have parameters, events, lifecycle methods (`OnInitializedAsync`) and support DI.'
      ],
      code: [{ name: 'Counter.razor', lang: 'text', src: c`
@page "/cart"
@rendermode InteractiveServer
@inject ICartService Cart

<h1>Cart (@items.Count)</h1>

@foreach (var item in items)
{
    <CartLine Item="item" OnRemove="Remove" />
}

<button class="btn" @onclick="Checkout" disabled="@(items.Count == 0)">Checkout</button>

@code {
    private List<CartItem> items = [];

    protected override async Task OnInitializedAsync() => items = await Cart.GetItemsAsync();

    private async Task Remove(CartItem item)
    {
        await Cart.RemoveAsync(item.Id);
        items.Remove(item);
    }

    private Task Checkout() => Cart.CheckoutAsync();
}
` }],
      qa: [['What is the difference between Interactive Server and Interactive WebAssembly render modes?', 'Interactive Server runs component code on the server and syncs UI over a SignalR connection; WebAssembly downloads the runtime and runs the code in the browser.']],
      related: ['signalr', 'app-models']
    }
  ]
});
