DN.track({
  id: 'tooling',
  title: 'Tooling & DevOps',
  ns: 'Tooling',
  stage: 'Quality and delivery',
  blurb: 'IDEs, analyzers, debugging and diagnostics, .NET tools, CI pipelines, containers, Aspire, OpenTelemetry, packaging and publishing.',
  topics: [
    {
      id: 'ides',
      title: 'IDEs and editors',
      level: 1,
      tags: ['visual studio', 'rider', 'vs code'],
      summary: 'Three main environments: Visual Studio (Windows), JetBrains Rider (all platforms) and VS Code with the C# Dev Kit. All use the same SDK, so projects work everywhere.',
      table: {
        title: 'Comparison',
        head: ['', 'Visual Studio 2026', 'Rider', 'VS Code + C# Dev Kit'],
        rows: [
          ['Platforms', 'Windows', 'Windows, macOS, Linux', 'Windows, macOS, Linux'],
          ['Strengths', 'Deepest debugger and profilers, WinForms/WPF designers', 'Fast refactorings, ReSharper inspections, great on macOS', 'Lightweight, huge extension ecosystem'],
          ['License', 'Community free for individuals and OSS; paid for teams', 'Free for non-commercial use; paid otherwise', 'Editor free; Dev Kit free for individuals, VS license for teams']
        ]
      },
      points: [
        'Learn the shortcuts for go to definition, find usages, rename, extract method and quick fixes; they pay off daily.',
        'Use the built-in test explorer and the debugger instead of print statements.',
        'Commit shared settings via `.editorconfig`, not personal IDE settings.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
# Open the current folder in VS Code with the C# Dev Kit installed
code .

# Rider and Visual Studio open .sln / .slnx files directly
open Shop.slnx
` }],
      qa: [['Which file should hold team-wide code style settings so every IDE applies them?', '.editorconfig at the repository root.']],
      related: ['analyzers-editorconfig', 'debugging']
    },
    {
      id: 'analyzers-editorconfig',
      title: 'Analyzers, .editorconfig and formatting',
      level: 2,
      tags: ['roslyn analyzers', 'editorconfig', 'dotnet format'],
      summary: 'Roslyn analyzers find bugs and style issues while you type and during the build. `.editorconfig` sets their severity, and `dotnet format` applies fixes. Together they keep a codebase consistent without review nitpicks.',
      points: [
        'The SDK includes the .NET analyzers (CAxxxx); raise their coverage with `<AnalysisLevel>latest-recommended</AnalysisLevel>`.',
        '`<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` keeps the build clean; enable it early in a project.',
        '`EnforceCodeStyleInBuild` makes IDExxxx style rules run during command-line builds too.',
        'Popular extra analyzers: Meziantou.Analyzer, Roslynator, SonarAnalyzer.CSharp, StyleCop.Analyzers.',
        'Run `dotnet format --verify-no-changes` in CI to fail on unformatted code.'
      ],
      code: [{ name: '.editorconfig', lang: 'text', src: c`
root = true

[*.cs]
indent_style = space
indent_size = 4
csharp_style_namespace_declarations = file_scoped:warning
csharp_style_var_for_built_in_types = true:suggestion
dotnet_style_prefer_collection_expression = when_types_loosely_match:suggestion

# Async methods must pass CancellationToken where possible
dotnet_diagnostic.CA2016.severity = warning
# Do not ignore the result of methods like string.Trim()
dotnet_diagnostic.CA1806.severity = error
# Private fields: _camelCase
dotnet_naming_rule.private_fields.symbols = private_fields
dotnet_naming_rule.private_fields.style = underscore_camel
dotnet_naming_rule.private_fields.severity = warning
dotnet_naming_symbols.private_fields.applicable_kinds = field
dotnet_naming_symbols.private_fields.applicable_accessibilities = private
dotnet_naming_style.underscore_camel.required_prefix = _
dotnet_naming_style.underscore_camel.capitalization = camel_case
` }, { name: 'Terminal', lang: 'sh', src: c`
dotnet format                       # fix style and analyzer issues
dotnet format --verify-no-changes   # CI check: non-zero exit if anything would change
` }],
      qa: [['What does EnforceCodeStyleInBuild do?', 'It runs the IDE code-style analyzers (IDExxxx) during dotnet build, so style rules configured in .editorconfig are enforced in CI, not just in the editor.']],
      related: ['sdk-style-projects', 'github-actions', 'clean-code']
    },
    {
      id: 'debugging',
      title: 'Debugging techniques',
      level: 1,
      tags: ['debugger', 'breakpoints', 'debuggerdisplay'],
      summary: 'The debugger is faster than print statements: pause at breakpoints, inspect and change variables, step through code, and evaluate expressions while the app runs.',
      points: [
        '**Conditional breakpoints** stop only when an expression is true; **hit counts** stop on the Nth hit.',
        '**Tracepoints** log a message without stopping, so you can add logging without recompiling.',
        '**Exception settings**: break when an exception is thrown, not only when unhandled.',
        '`[DebuggerDisplay]` controls how objects appear in watch windows; `Debugger.Break()` forces a break in code.',
        'Turn off Just My Code to step into framework source, with Source Link downloading the exact sources.',
        'Attach to a running process or container when you cannot start it from the IDE.'
      ],
      code: [{ src: c`
[DebuggerDisplay("Order {Id} | {Status} | {Total,nq}")]
public class Order
{
    public Guid Id { get; init; }
    public OrderStatus Status { get; set; }
    public decimal Total { get; set; }
}

public void Process(Order order)
{
    Debug.Assert(order.Total >= 0, "Total must never be negative");   // only in Debug builds

#if DEBUG
    if (order.Total > 10_000) Debugger.Break();                         // stop here during investigation
#endif
}
` }],
      tip: 'When a bug only happens in production, reproduce it with the same data in a test first. A failing test documents the bug and proves the fix.',
      qa: [['What is a tracepoint?', 'A breakpoint that logs a message (which can include expressions) to the output window and continues, instead of pausing execution.']],
      related: ['diagnostics-tools', 'ides']
    },
    {
      id: 'diagnostics-tools',
      title: 'Diagnostics: counters, traces and dumps',
      level: 3,
      tags: ['dotnet-counters', 'dotnet-trace', 'dotnet-dump', 'profiling'],
      summary: 'The .NET diagnostic CLI tools work on any OS, including inside containers: watch live metrics with dotnet-counters, record CPU and event traces with dotnet-trace, and capture memory with dotnet-dump and dotnet-gcdump.',
      points: [
        '**dotnet-counters**: live CPU, GC, allocation rate, thread pool queue length, exception count, requests per second.',
        '**dotnet-trace**: records EventPipe traces (CPU sampling, GC events); open them in PerfView, Visual Studio or speedscope.',
        '**dotnet-dump**: full process dump; analyse with `dumpheap -stat`, `gcroot`, `clrstack`, `syncblk` to find leaks and deadlocks.',
        '**dotnet-gcdump**: lighter heap snapshot of object counts and sizes.',
        'Rising thread-pool queue length with low CPU is the classic sign of sync-over-async starvation.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet tool install -g dotnet-counters
dotnet tool install -g dotnet-trace
dotnet tool install -g dotnet-dump

dotnet-counters ps                                        # find the process id
dotnet-counters monitor -p 4242 --counters System.Runtime,Microsoft.AspNetCore.Hosting

dotnet-trace collect -p 4242 --profile cpu-sampling --duration 00:00:30

dotnet-dump collect -p 4242
dotnet-dump analyze core_20261207_101500
# > dumpheap -stat           which types use the most memory
# > gcroot 0x7f3a1c0a2b10    why is this object still alive
# > clrstack -all            what is every thread doing
` }],
      qa: [['Which counter suggests thread-pool starvation?', 'A growing ThreadPool Queue Length (work items waiting) while CPU stays low, often with thread count slowly climbing.']],
      related: ['garbage-collector', 'performance-mindset', 'opentelemetry', 'async-pitfalls']
    },
    {
      id: 'global-local-tools',
      title: '.NET tools',
      level: 1,
      tags: ['dotnet tool', 'manifest', 'dnx'],
      summary: '.NET tools are console apps distributed as NuGet packages. Install them globally for yourself, or locally in a repo manifest so everyone (and CI) uses the same versions.',
      points: [
        'Global: `dotnet tool install -g dotnet-ef`; the command is available everywhere.',
        'Local: `dotnet new tool-manifest` creates `.config/dotnet-tools.json`; `dotnet tool restore` installs everything listed.',
        '.NET 10 adds `dnx` (and `dotnet tool exec`) to run a tool once without installing it.',
        'Build your own tool with `<PackAsTool>true</PackAsTool>` and `dotnet pack`.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet new tool-manifest
dotnet tool install dotnet-ef
dotnet tool install csharpier
dotnet tool restore                # in CI or after cloning

dotnet ef migrations list
dotnet csharpier format .

dnx dotnet-serve -- -o             # .NET 10: run once, no install
` }],
      qa: [['Why prefer a local tool manifest over global tools for a team repo?', 'The manifest is committed, so every developer and CI agent restores the exact same tool versions with dotnet tool restore.']],
      related: ['dotnet-cli', 'versioning-releasing']
    },
    {
      id: 'hot-reload',
      title: 'dotnet watch and Hot Reload',
      level: 1,
      tags: ['hot reload', 'watch', 'productivity'],
      summary: '`dotnet watch` rebuilds and reruns on file changes; Hot Reload applies many code edits to the running app without restarting it, keeping state.',
      points: [
        'Works for ASP.NET Core, Blazor, console apps and tests (`dotnet watch test`).',
        '"Rude edits" (changing a method signature in some ways, adding fields to structs) need a restart; watch offers to restart automatically.',
        'Razor, CSS and many method-body changes apply instantly.',
        'Use `--no-hot-reload` when you want a clean restart every time.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet watch --project src/Shop.Api
dotnet watch test --project tests/Shop.Domain.Tests
` }],
      qa: [['What is a rude edit in Hot Reload?', 'A code change the runtime cannot apply to a running process (for example certain signature or type layout changes), which requires restarting the app.']],
      related: ['dotnet-cli', 'ides']
    },
    {
      id: 'github-actions',
      title: 'CI with GitHub Actions',
      level: 2,
      tags: ['ci', 'github actions', 'pipeline'],
      summary: 'A CI pipeline restores, builds, tests and checks formatting on every push and pull request, so the main branch always builds. Add packaging or deployment once the basics are green.',
      points: [
        '`actions/setup-dotnet` installs the SDK; with `global-json-file` it uses your pinned version.',
        'Cache NuGet packages keyed on lock files or project files.',
        'Run `dotnet build -c Release --no-restore` then `dotnet test --no-build`.',
        'Publish test results and coverage as artifacts; fail on vulnerable packages.',
        'Use OIDC federation for cloud deploys instead of long-lived secrets.'
      ],
      code: [{ name: '.github/workflows/ci.yml', lang: 'yaml', src: c`
name: ci
on:
  push:
    branches: [main]
  pull_request:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-dotnet@v4
        with:
          global-json-file: global.json
          cache: true
          cache-dependency-path: "**/packages.lock.json"
      - run: dotnet restore --locked-mode
      - run: dotnet format --verify-no-changes --no-restore
      - run: dotnet build -c Release --no-restore
      - run: dotnet test -c Release --no-build --collect:"XPlat Code Coverage"
      - run: dotnet list package --vulnerable --include-transitive
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: coverage
          path: "**/coverage.cobertura.xml"

  pack:
    needs: build
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-dotnet@v4
      - run: dotnet pack -c Release -o out
      - run: dotnet nuget push "out/*.nupkg" -k ${'$'}{{ secrets.NUGET_API_KEY }} -s https://api.nuget.org/v3/index.json
` }],
      qa: [['Why use dotnet restore --locked-mode in CI?', 'It fails the build if packages.lock.json would change, guaranteeing CI restores exactly the dependency versions that were reviewed.']],
      related: ['analyzers-editorconfig', 'code-coverage', 'docker']
    },
    {
      id: 'docker',
      title: 'Containers for .NET',
      level: 2,
      tags: ['docker', 'containers', 'chiseled'],
      summary: 'Package apps as container images with a multi-stage Dockerfile, or let the SDK build the image directly with `dotnet publish /t:PublishContainer`, no Dockerfile needed.',
      points: [
        'Official images: `mcr.microsoft.com/dotnet/sdk` to build, `aspnet` or `runtime` to run, `runtime-deps` for self-contained and AOT apps.',
        '**Chiseled** Ubuntu images contain only what .NET needs: no shell, no package manager, non-root by default. Smaller and more secure.',
        'Since .NET 8, images listen on port 8080 and provide a non-root `app` user (`USER $APP_UID`).',
        'Copy project files and restore before copying the rest, so Docker caches the restore layer.',
        'Set memory limits; the GC respects container limits automatically.'
      ],
      code: [{ name: 'Dockerfile', lang: 'docker', src: c`
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Directory.Packages.props Directory.Build.props ./
COPY src/Shop.Api/Shop.Api.csproj src/Shop.Api/
RUN dotnet restore src/Shop.Api/Shop.Api.csproj
COPY . .
RUN dotnet publish src/Shop.Api -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled AS final
WORKDIR /app
COPY --from=build /app .
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Shop.Api.dll"]
` }, { name: 'Terminal', lang: 'sh', src: c`
# No Dockerfile: the SDK builds and tags the image
dotnet publish src/Shop.Api -c Release /t:PublishContainer \
  -p:ContainerRepository=shop-api -p:ContainerFamily=noble-chiseled

docker run --rm -p 8080:8080 -e ConnectionStrings__Shop="Host=db;..." shop-api
` }],
      qa: [['What is a chiseled .NET container image?', 'A minimal Ubuntu-based image with only the files .NET needs: no shell or package manager, non-root by default, giving a smaller attack surface and size.']],
      related: ['publishing', 'aspire', 'health-checks', 'github-actions']
    },
    {
      id: 'aspire',
      title: 'Aspire',
      level: 2,
      tags: ['aspire', 'orchestration', 'cloud-native'],
      summary: 'Aspire (formerly .NET Aspire) describes a distributed app in C#: services, databases, caches and queues in an AppHost project. One command starts everything locally with a dashboard showing logs, traces and metrics.',
      points: [
        'The **AppHost** declares resources (`AddPostgres`, `AddRedis`, `AddProject<T>`) and wires references, which become connection strings and service discovery.',
        '**Service defaults** add OpenTelemetry, health checks, service discovery and resilience to every project.',
        '**Integrations** (`AddNpgsqlDbContext`, `AddRedisClient`) configure clients with health checks and telemetry.',
        'The dashboard shows structured logs, distributed traces and metrics across services during development.',
        'Deploy with `aspire publish` or `aspire deploy` to Azure Container Apps, Kubernetes or Docker Compose targets.'
      ],
      code: [{ name: 'AppHost.cs', src: c`
var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddPostgres("pg").WithDataVolume();
var shopDb = postgres.AddDatabase("shop");
var cache = builder.AddRedis("cache");
var queue = builder.AddRabbitMQ("bus");

var api = builder.AddProject<Projects.Shop_Api>("api")
    .WithReference(shopDb).WaitFor(shopDb)
    .WithReference(cache)
    .WithReference(queue);

builder.AddProject<Projects.Shop_Web>("web")
    .WithExternalHttpEndpoints()
    .WithReference(api);

builder.Build().Run();
` }, { name: 'Shop.Api/Program.cs', src: c`
var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();                       // OpenTelemetry, health, discovery, resilience
builder.AddNpgsqlDbContext<ShopDb>("shop");         // connection string injected by the AppHost
builder.AddRedisClient("cache");

var app = builder.Build();
app.MapDefaultEndpoints();                          // /health and /alive
app.Run();
` }],
      compare: {
        title: 'Aspire vs Docker Compose',
        intro: 'Both start a multi-service app on your machine with one command: `aspire run` (or `dotnet run` on the AppHost) versus `docker compose up`. They differ in how the app is described, how services are wired together, and what you get beyond starting containers.',
        head: ['', 'Aspire', 'Docker Compose'],
        rows: [
          ['Written in', 'C# in an AppHost project, with IntelliSense, refactoring and compile-time checks', 'YAML (`compose.yaml`), checked with `docker compose config`'],
          ['What runs', '.NET projects run as normal processes, so the debugger, breakpoints across services and hot reload just work; databases, caches and brokers run as containers', 'Everything runs in containers: each service needs a Dockerfile or image, and debugging means attaching to processes inside containers'],
          ['Wiring services', '`WithReference(db)` injects the connection string or service URL into the project as configuration', 'Every connection string and URL is written by hand as an environment variable, with service names as host names'],
          ['Startup order', '`WaitFor(db)` holds a project back until the resource reports healthy; hosting integrations include the health checks', '`depends_on` with `condition: service_healthy`, plus a `healthcheck` that you write for each image'],
          ['Ports and secrets', 'Container ports are assigned and proxied for you; database and broker passwords are generated and kept in the AppHost\'s user secrets; your own secrets use `AddParameter("name", secret: true)`', 'You pick host ports and keep them free; passwords sit in the file or in an `.env` file that must stay out of source control'],
          ['Observability', 'A dashboard with console logs, structured logs, distributed traces and metrics for every service, with no extra setup', 'Nothing built in beyond `docker compose logs`; add containers such as an OpenTelemetry collector, Jaeger, Grafana or the standalone Aspire dashboard'],
          ['Languages', 'The AppHost is .NET code; it can run .NET projects, Node.js and Python apps, and any container image', 'Language-agnostic: anything that runs in a container, and familiar to most developers and ops teams'],
          ['Prerequisites', 'The .NET SDK, plus Docker or Podman for container resources', 'Docker or Podman with Compose'],
          ['Integration tests', '`DistributedApplicationTestingBuilder` (Aspire.Hosting.Testing) starts the whole app model inside a test', 'Start the stack before the tests, for example `docker compose up --wait` in CI'],
          ['Deployment', 'The same model publishes to Azure Container Apps, Kubernetes or Docker Compose (`aspire publish`, `aspire deploy`)', '`docker compose up -d` on a single host; for a cluster, translate it to Kubernetes manifests (for example with Kompose)'],
          ['Best fit', '.NET-centred systems with several services, where the inner development loop and telemetry matter', 'Mixed-language teams, small setups, and single-host environments that already run on Compose']
        ],
        code: [
          { label: 'Aspire', name: 'AppHost.cs', src: c`
var builder = DistributedApplication
    .CreateBuilder(args);

var postgres = builder
    .AddPostgres("postgres")
    .WithDataVolume();
var db = postgres.AddDatabase("shopdb");
var cache = builder.AddRedis("cache");
var bus = builder.AddRabbitMQ("bus");

builder.AddProject<Projects.Api>("api")
    .WithReference(db).WaitFor(db)
    .WithReference(cache).WaitFor(cache)
    .WithReference(bus).WaitFor(bus)
    .WithExternalHttpEndpoints();

builder.AddProject<Projects.Jobs>("jobs")
    .WithReference(db).WaitFor(db)
    .WithReference(bus).WaitFor(bus);

builder.Build().Run();

// Generated: connection strings, ports,
// passwords, health checks, startup order
// and telemetry wiring to the dashboard.
` },
          { label: 'Docker Compose', name: 'compose.yaml', lang: 'yaml', src: c`
# Local development only: never commit
# real passwords.
services:
  postgres:
    image: postgres:17
    environment:
      POSTGRES_USER: shop
      POSTGRES_PASSWORD: dev-secret
      POSTGRES_DB: shopdb
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: pg_isready -U shop -d shopdb
      interval: 5s
      retries: 10

  cache:
    image: redis:8
    healthcheck:
      test: redis-cli ping
      interval: 5s

  bus:
    image: rabbitmq:4-management
    environment:
      RABBITMQ_DEFAULT_USER: shop
      RABBITMQ_DEFAULT_PASS: dev-secret
    healthcheck:
      test: rabbitmq-diagnostics -q ping
      interval: 10s

  api:
    build:
      context: .
      dockerfile: src/Api/Dockerfile
    ports:
      - "8080:8080"
    environment:
      ConnectionStrings__shopdb: >-
        Host=postgres;Database=shopdb;
        Username=shop;Password=dev-secret
      ConnectionStrings__cache: cache:6379
      ConnectionStrings__bus: >-
        amqp://shop:dev-secret@bus:5672
    depends_on:
      postgres:
        condition: service_healthy
      cache:
        condition: service_healthy
      bus:
        condition: service_healthy

  jobs:
    build:
      context: .
      dockerfile: src/Jobs/Dockerfile
    environment:
      ConnectionStrings__shopdb: >-
        Host=postgres;Database=shopdb;
        Username=shop;Password=dev-secret
      ConnectionStrings__bus: >-
        amqp://shop:dev-secret@bus:5672
    depends_on:
      postgres:
        condition: service_healthy
      bus:
        condition: service_healthy

volumes:
  pgdata:

# No telemetry: add a collector or a
# dashboard container yourself.
` }
        ],
        note: 'The service code is the same under both: `builder.AddNpgsqlDbContext<ShopDb>("shopdb")` reads `ConnectionStrings__shopdb`, whoever sets it. They are not either/or, either. A common setup uses Aspire for development and generates a Compose file for a single-host environment: add `builder.AddDockerComposeEnvironment("compose")` (package Aspire.Hosting.Docker) and run `aspire publish`.'
      },
      qa: [['What does WithReference do in an Aspire AppHost?', 'It makes one resource available to another: Aspire injects the connection string or service discovery endpoint as configuration into the referencing project.']],
      related: ['opentelemetry', 'docker', 'service-discovery', 'health-checks']
    },
    {
      id: 'opentelemetry',
      title: 'OpenTelemetry',
      level: 2,
      tags: ['observability', 'tracing', 'metrics', 'otel'],
      summary: 'OpenTelemetry is the vendor-neutral standard for traces, metrics and logs. .NET emits telemetry through `ActivitySource`, `Meter` and `ILogger`, and the OpenTelemetry SDK exports it via OTLP to any backend.',
      points: [
        '**Traces** follow a request across services; each step is a span (`Activity` in .NET).',
        '**Metrics** are aggregated numbers: request rate, latency histograms, queue length, business counters.',
        'Instrumentation packages cover ASP.NET Core, HttpClient, EF Core, gRPC, Redis and more.',
        'Create custom spans with `ActivitySource.StartActivity` and custom metrics with `IMeterFactory`.',
        'Export with OTLP to Aspire dashboard, Jaeger, Grafana (Tempo, Prometheus, Loki), Azure Monitor, Datadog, Honeycomb.'
      ],
      code: [{ src: c`
builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService("shop-api"))
    .WithTracing(t => t
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddSource(OrderTelemetry.SourceName))
    .WithMetrics(m => m
        .AddAspNetCoreInstrumentation()
        .AddRuntimeInstrumentation()
        .AddMeter(OrderTelemetry.SourceName))
    .UseOtlpExporter();                                   // OTEL_EXPORTER_OTLP_ENDPOINT
builder.Logging.AddOpenTelemetry(o => o.IncludeScopes = true);

public sealed class OrderTelemetry
{
    public const string SourceName = "Shop.Orders";
    private static readonly ActivitySource Source = new(SourceName);
    private readonly Counter<long> _placed;
    private readonly Histogram<double> _value;

    public OrderTelemetry(IMeterFactory meters)
    {
        var meter = meters.Create(SourceName);
        _placed = meter.CreateCounter<long>("shop.orders.placed");
        _value = meter.CreateHistogram<double>("shop.orders.value", unit: "USD");
    }

    public Activity? StartCheckout(Guid cartId) =>
        Source.StartActivity("checkout")?.SetTag("cart.id", cartId);

    public void OrderPlaced(decimal total, string country)
    {
        _placed.Add(1, new KeyValuePair<string, object?>("country", country));
        _value.Record((double)total);
    }
}
` }],
      qa: [['What .NET types represent OpenTelemetry spans and metrics?', 'Spans are System.Diagnostics.Activity objects created from an ActivitySource; metrics use System.Diagnostics.Metrics.Meter instruments such as Counter and Histogram.']],
      related: ['logging', 'aspire', 'diagnostics-tools', 'serilog']
    },
    {
      id: 'versioning-releasing',
      title: 'Packaging and versioning libraries',
      level: 2,
      tags: ['semver', 'nuget pack', 'source link'],
      summary: 'Publishing a library means stable versions, good metadata and debuggability. Follow SemVer, derive versions from git, and ship Source Link and symbols.',
      points: [
        '**SemVer**: MAJOR for breaking changes, MINOR for new features, PATCH for fixes; `-preview.1` suffixes mark prereleases.',
        'Derive versions from git tags with MinVer or Nerdbank.GitVersioning instead of editing files.',
        'Source Link is on by default for GitHub and Azure Repos in .NET 8+, so consumers can step into your code.',
        'Ship a symbol package (`.snupkg`), README, license expression and repository URL.',
        'Use the Microsoft.CodeAnalysis.PublicApiAnalyzers or package validation (`EnablePackageValidation`) to catch accidental breaking changes.'
      ],
      code: [{ name: 'Shop.Client.csproj', lang: 'xml', src: c`
<PropertyGroup>
  <TargetFrameworks>net8.0;net10.0</TargetFrameworks>
  <PackageId>Acme.Shop.Client</PackageId>
  <Description>Typed client for the Shop API.</Description>
  <PackageLicenseExpression>MIT</PackageLicenseExpression>
  <PackageReadmeFile>README.md</PackageReadmeFile>
  <RepositoryUrl>https://github.com/acme/shop-client</RepositoryUrl>
  <IncludeSymbols>true</IncludeSymbols>
  <SymbolPackageFormat>snupkg</SymbolPackageFormat>
  <EnablePackageValidation>true</EnablePackageValidation>
  <PackageValidationBaselineVersion>2.0.0</PackageValidationBaselineVersion>
</PropertyGroup>
<ItemGroup>
  <None Include="README.md" Pack="true" PackagePath="/" />
  <PackageReference Include="MinVer" PrivateAssets="all" />
</ItemGroup>
` }],
      qa: [['Under SemVer, which version part changes for a breaking API change?', 'The major version (for example 2.4.1 to 3.0.0).']],
      related: ['nuget', 'github-actions']
    },
    {
      id: 'publishing',
      title: 'Publishing and deployment options',
      level: 2,
      tags: ['publish', 'self-contained', 'single-file', 'rid'],
      summary: '`dotnet publish` prepares an app for deployment. Choose framework-dependent (small, needs the runtime installed) or self-contained (includes the runtime), and optionally single-file, trimmed, ReadyToRun or Native AOT.',
      table: {
        title: 'Publish modes',
        head: ['Mode', 'Needs runtime on host', 'Size', 'Typical use'],
        rows: [
          ['Framework-dependent', 'Yes', 'Smallest', 'Servers and containers with the aspnet image'],
          ['Self-contained', 'No', 'Large (~70 MB+)', 'Machines you do not control'],
          ['Single-file', 'Optional', 'One executable', 'CLI tools, simple distribution'],
          ['Trimmed', 'No', 'Smaller', 'Self-contained apps that avoid reflection'],
          ['Native AOT', 'No', 'Small, native', 'CLIs, serverless, fast-start containers']
        ]
      },
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet publish -c Release                                    # framework-dependent, current OS
dotnet publish -c Release -r linux-x64 --self-contained       # includes the runtime
dotnet publish -c Release -r win-x64 -p:PublishSingleFile=true --self-contained
dotnet publish -c Release -r osx-arm64 -p:PublishTrimmed=true --self-contained
dotnet publish -c Release -r linux-x64 -p:PublishAot=true
` }],
      qa: [['What is a runtime identifier (RID)?', 'A string naming the target OS and CPU, such as linux-x64, win-arm64 or osx-arm64, needed for self-contained, single-file and AOT publishing.']],
      related: ['native-aot-trimming', 'docker', 'compilation-pipeline']
    }
  ]
});
