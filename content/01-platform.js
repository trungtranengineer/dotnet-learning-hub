DN.track({
  id: 'platform',
  title: 'Platform & Runtime',
  ns: 'Platform',
  stage: 'Foundations',
  blurb: 'What .NET actually is, how your code is compiled and run, and the runtime services (types, memory, exceptions) every other topic builds on.',
  topics: [
    {
      id: 'what-is-dotnet',
      title: 'What .NET is',
      level: 1,
      tags: ['runtime', 'sdk', 'lts'],
      summary: '.NET is a free, open-source, cross-platform developer platform: a runtime (the CLR), a huge base class library, an SDK with compilers and the `dotnet` CLI, and languages such as C#, F# and VB.',
      points: [
        '**Runtime (CLR)** loads assemblies, JIT-compiles IL, manages memory with a garbage collector and enforces type safety.',
        '**Base Class Library (BCL)** gives you collections, IO, networking, JSON, crypto, threading and more, under `System.*` namespaces.',
        '**SDK** contains the Roslyn compilers, MSBuild, NuGet and the `dotnet` CLI. The runtime alone only runs apps, the SDK builds them.',
        '**.NET Framework** (4.8.x) is the old Windows-only edition and only gets fixes. New work targets modern .NET (5 and later).',
        'A new major version ships every November. Even numbers are **LTS** (3 years of support), odd numbers are **STS** (24 months since .NET 9).'
      ],
      table: {
        title: 'Recent releases',
        head: ['Version', 'Released', 'Support', 'C# version'],
        rows: [
          ['.NET 8', 'Nov 2023', 'LTS, ended Nov 2026', 'C# 12'],
          ['.NET 9', 'Nov 2024', 'STS, ended Nov 2026', 'C# 13'],
          ['.NET 10', 'Nov 2025', 'LTS, until Nov 2028', 'C# 14'],
          ['.NET 11', 'Nov 2026', 'STS, until Nov 2028', 'C# 15']
        ]
      },
      code: [{ name: 'Terminal', lang: 'sh', src: c`
# Which SDKs and runtimes are installed?
dotnet --list-sdks
dotnet --list-runtimes

# Full environment info (OS, RID, SDK path)
dotnet --info
` }],
      tip: 'Pin the SDK for a repo with a `global.json` file so every machine and CI agent builds with the same compiler.',
      qa: [
        ['What is the difference between the .NET SDK and the .NET runtime?', 'The runtime only executes apps (CLR + libraries). The SDK adds everything needed to build them: compilers, MSBuild, NuGet and the dotnet CLI.'],
        ['What do LTS and STS mean?', 'Long Term Support releases (even numbers) get 3 years of patches. Standard Term Support releases (odd numbers) get 24 months.']
      ],
      related: ['compilation-pipeline', 'dotnet-cli', 'csharp-versions']
    },
    {
      id: 'app-models',
      title: 'What you can build',
      level: 1,
      tags: ['web', 'desktop', 'mobile', 'cloud'],
      summary: 'One language and one base library cover web APIs, desktop apps, mobile apps, cloud functions, games, IoT and machine learning.',
      table: {
        title: 'Workloads and frameworks',
        head: ['Kind of app', 'Main options'],
        rows: [
          ['Web APIs and sites', 'ASP.NET Core (Minimal APIs, MVC, Razor Pages), Blazor'],
          ['Real-time', 'SignalR, gRPC'],
          ['Desktop', 'WPF, WinForms, WinUI 3 (Windows); .NET MAUI, Avalonia, Uno (cross-platform)'],
          ['Mobile', '.NET MAUI, Avalonia, Uno Platform'],
          ['Cloud and serverless', 'Azure Functions, AWS Lambda, containers, Aspire'],
          ['Background workers', 'Worker Service template (`BackgroundService`)'],
          ['Games', 'Unity, Godot (C# scripting), MonoGame, Stride'],
          ['Machine learning and AI', 'ML.NET, ONNX Runtime, Microsoft.Extensions.AI, Semantic Kernel'],
          ['CLI tools', 'Console apps, System.CommandLine, .NET global tools']
        ]
      },
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet new list            # every installed template
dotnet new webapi -n Shop.Api
dotnet new worker -n Shop.Worker
dotnet new blazor -n Shop.Web
dotnet new classlib -n Shop.Domain
dotnet new xunit -n Shop.Tests
` }],
      qa: [['Which template creates a long-running background process with DI, configuration and logging?', 'The Worker Service template (`dotnet new worker`), built on the Generic Host and `BackgroundService`.']],
      related: ['dotnet-cli', 'hosting-program', 'blazor']
    },
    {
      id: 'dotnet-cli',
      title: 'The dotnet CLI',
      level: 1,
      tags: ['cli', 'build', 'tooling'],
      summary: 'The `dotnet` command creates, builds, runs, tests, packs and publishes projects. Every IDE calls the same commands under the hood, so knowing them makes CI scripts easy.',
      points: [
        '`dotnet new` scaffolds from templates; `dotnet sln add` wires projects into a solution.',
        '`dotnet build` restores and compiles; `dotnet run` builds then runs; `dotnet watch` reruns on file changes with hot reload.',
        '`dotnet test` runs any test framework through the test platform; filter with `--filter`.',
        '`dotnet publish -c Release` produces deployable output; add `-r linux-x64 --self-contained` for a runtime-included build.',
        '`dotnet add package` and `dotnet list package --outdated --vulnerable` manage NuGet dependencies.'
      ],
      code: [{ name: 'Terminal', lang: 'sh', src: c`
dotnet new sln -n Shop
dotnet new webapi -n Shop.Api -o src/Shop.Api
dotnet sln add src/Shop.Api

dotnet add src/Shop.Api package Serilog.AspNetCore
dotnet build -c Release
dotnet test --filter "Category=Unit"
dotnet watch --project src/Shop.Api

dotnet publish src/Shop.Api -c Release -r linux-x64 -o out
dotnet list package --outdated --vulnerable
` }],
      tip: 'Since .NET 10, `dotnet new sln` creates the leaner XML-based `.slnx` format. Convert an old file with `dotnet sln migrate`.',
      qa: [['Which command checks your NuGet dependencies for known vulnerabilities?', '`dotnet list package --vulnerable` (add `--include-transitive` to include indirect packages).']],
      related: ['sdk-style-projects', 'nuget', 'global-local-tools']
    },
    {
      id: 'file-based-apps',
      title: 'File-based apps',
      level: 1,
      tags: ['.net 10', 'scripting', 'cli'],
      summary: 'Since .NET 10 you can run a single `.cs` file with `dotnet run app.cs`, with no project file. Directives at the top pull in packages and SDKs, which makes C# work like a scripting language.',
      points: [
        '`#:package Name@Version` references a NuGet package; `#:sdk Microsoft.NET.Sdk.Web` switches to the web SDK.',
        '`#:property` sets MSBuild properties such as `TargetFramework`.',
        'Add a shebang line (`#!/usr/bin/env dotnet`) and `chmod +x` to run it directly on Unix.',
        'When the script grows, `dotnet project convert app.cs` turns it into a normal project.'
      ],
      code: [{ name: 'hello.cs', lang: 'cs', src: c`
#!/usr/bin/env dotnet
#:package Humanizer@2.14.1

using Humanizer;

var released = DateTimeOffset.Parse("2025-11-11");
Console.WriteLine($"Released {released.Humanize()}");
Console.WriteLine("file_based_apps".Humanize(LetterCasing.Title));
` }, { name: 'Terminal', lang: 'sh', src: c`
dotnet run hello.cs
# or, after chmod +x hello.cs
./hello.cs
` }],
      qa: [['How do you reference a NuGet package from a file-based app?', 'With a directive at the top of the file: `#:package Humanizer@2.14.1`.']],
      related: ['dotnet-cli', 'program-structure']
    },
    {
      id: 'sdk-style-projects',
      title: 'Project files and MSBuild',
      level: 2,
      tags: ['csproj', 'msbuild', 'build'],
      summary: 'A `.csproj` is an MSBuild file. SDK-style projects are short because the SDK supplies defaults: every `.cs` file is included, and you only declare what differs.',
      points: [
        '`TargetFramework` (or `TargetFrameworks` for multi-targeting) picks the API surface, for example `net10.0`.',
        '`Nullable`, `ImplicitUsings`, `LangVersion` and `TreatWarningsAsErrors` set compiler behaviour.',
        '`Directory.Build.props` in a parent folder applies shared settings to every project below it.',
        '**Central Package Management**: put versions in `Directory.Packages.props` and leave them off each `PackageReference`.',
        '`ProjectReference` links projects; `InternalsVisibleTo` exposes internals to a test project.'
      ],
      code: [
        { name: 'Shop.Api.csproj', lang: 'xml', src: c`
<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
  </PropertyGroup>

  <ItemGroup>
    <PackageReference Include="Serilog.AspNetCore" />
    <ProjectReference Include="..\Shop.Domain\Shop.Domain.csproj" />
    <InternalsVisibleTo Include="Shop.Api.Tests" />
  </ItemGroup>
</Project>
` },
        { name: 'Directory.Build.props', lang: 'xml', src: c`
<Project>
  <PropertyGroup>
    <LangVersion>latest</LangVersion>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
    <AnalysisLevel>latest-recommended</AnalysisLevel>
    <EnforceCodeStyleInBuild>true</EnforceCodeStyleInBuild>
  </PropertyGroup>
</Project>
` },
        { name: 'Directory.Packages.props', lang: 'xml', src: c`
<Project>
  <PropertyGroup>
    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>
  </PropertyGroup>
  <ItemGroup>
    <PackageVersion Include="Serilog.AspNetCore" Version="9.0.0" />
    <PackageVersion Include="xunit.v3" Version="3.0.0" />
  </ItemGroup>
</Project>
` }
      ],
      tip: 'Run `dotnet build -bl` to write a binary log and open it in the MSBuild Structured Log Viewer when a build behaves strangely.',
      qa: [['What does Central Package Management solve?', 'Version drift: every project in the repo gets the package version declared once in `Directory.Packages.props`.']],
      related: ['nuget', 'dotnet-cli', 'analyzers-editorconfig']
    },
    {
      id: 'nuget',
      title: 'NuGet packages',
      level: 1,
      tags: ['packages', 'dependencies'],
      summary: 'NuGet is the package manager for .NET. Packages are zip files (`.nupkg`) with compiled assemblies and metadata, restored from nuget.org or private feeds.',
      points: [
        'Versions follow SemVer. `Version="9.0.0"` means at least 9.0.0; NuGet picks the lowest version that satisfies every constraint.',
        'Transitive dependencies come along automatically. Use `dotnet list package --include-transitive` to see them.',
        '`nuget.config` declares feeds; **package source mapping** pins which feed may supply which package IDs, which blocks dependency-confusion attacks.',
        'Lock files (`RestorePackagesWithLockFile`) make restores reproducible in CI.',
        'Create your own package with `dotnet pack` and push with `dotnet nuget push`.'
      ],
      code: [{ name: 'nuget.config', lang: 'xml', src: c`
<configuration>
  <packageSources>
    <clear />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />
    <add key="company" value="https://pkgs.dev.azure.com/acme/_packaging/feed/nuget/v3/index.json" />
  </packageSources>
  <packageSourceMapping>
    <packageSource key="nuget.org"><package pattern="*" /></packageSource>
    <packageSource key="company"><package pattern="Acme.*" /></packageSource>
  </packageSourceMapping>
</configuration>
` }],
      warn: 'Check the license before adopting a package. Several popular libraries (MediatR, AutoMapper, MassTransit 9, FluentAssertions 8) moved to commercial licenses in 2025.',
      qa: [['How does package source mapping improve security?', 'It restricts which feed may provide each package ID, so an attacker cannot publish a same-named package to a public feed and have it restored instead of your private one.']],
      related: ['sdk-style-projects', 'versioning-releasing']
    },
    {
      id: 'assemblies-namespaces',
      title: 'Assemblies, namespaces and access',
      level: 1,
      tags: ['assembly', 'namespace', 'access modifiers'],
      summary: 'An **assembly** (`.dll` or `.exe`) is the unit of deployment and versioning. A **namespace** is only a naming scope. Access modifiers decide who can see a member.',
      points: [
        'One project compiles to one assembly. It contains IL, metadata describing every type, and a manifest.',
        'Namespaces can span assemblies, and an assembly can hold many namespaces.',
        'Default accessibility: types are `internal`, members are `private`.',
        'Prefer the narrowest access that works. `internal` is a good default for implementation types in a library.'
      ],
      table: {
        title: 'Access modifiers',
        head: ['Modifier', 'Visible to'],
        rows: [
          ['`public`', 'Everyone'],
          ['`internal`', 'Code in the same assembly'],
          ['`protected`', 'The type and its subclasses'],
          ['`protected internal`', 'Same assembly OR subclasses'],
          ['`private protected`', 'Subclasses in the same assembly'],
          ['`private`', 'Only the containing type'],
          ['`file`', 'Only the source file (types only, C# 11)']
        ]
      },
      code: [{ src: c`
namespace Shop.Billing;

public sealed class InvoiceService      // part of the public API
{
    private readonly TaxCalculator _tax = new();

    public decimal Total(decimal net) => net + _tax.For(net);
}

internal sealed class TaxCalculator     // hidden from other assemblies
{
    internal decimal For(decimal net) => net * 0.2m;
}
` }],
      qa: [['What is the default access level of a top-level class with no modifier?', '`internal`: visible only inside its own assembly.']],
      related: ['sdk-style-projects', 'classes-objects']
    },
    {
      id: 'compilation-pipeline',
      title: 'IL, JIT and AOT compilation',
      level: 2,
      tags: ['jit', 'il', 'aot', 'roslyn'],
      summary: 'Roslyn compiles C# into **IL** (intermediate language). At run time the **JIT** compiles each method to native code the first time it is called. Ahead-of-time options trade flexibility for faster startup.',
      points: [
        '**Tiered compilation**: methods start at tier 0 (quick, unoptimised) and hot ones are recompiled at tier 1 with full optimisation.',
        '**Dynamic PGO** (on by default since .NET 8) instruments tier-0 code and uses the observed types and branches to optimise tier 1, for example devirtualising interface calls.',
        '**ReadyToRun** ships precompiled native code inside the assembly to cut startup time, while keeping the IL so the JIT can still re-optimise.',
        '**Native AOT** compiles the whole app to a self-contained native binary: no JIT, fast startup, small memory, but no runtime code generation and reflection needs care.',
        '**On-stack replacement (OSR)** lets a long-running loop switch from tier 0 to optimised code mid-method.'
      ],
      table: {
        title: 'Compilation modes',
        head: ['Mode', 'Startup', 'Peak speed', 'Limits'],
        rows: [
          ['JIT (default)', 'Slower', 'Best (PGO)', 'None'],
          ['ReadyToRun', 'Faster', 'Best after rejit', 'Bigger files'],
          ['Native AOT', 'Fastest', 'Good', 'No dynamic codegen, trimming rules']
        ]
      },
      code: [{ name: 'App.csproj', lang: 'xml', src: c`
<PropertyGroup>
  <!-- ReadyToRun: precompiled code plus IL -->
  <PublishReadyToRun>true</PublishReadyToRun>

  <!-- Or Native AOT: one native executable, no JIT -->
  <!-- <PublishAot>true</PublishAot> -->
</PropertyGroup>
` }],
      tip: 'Paste code into sharplab.io to see the IL and JIT assembly that Roslyn and RyuJIT produce. It is the quickest way to learn what the compiler does with your C#.',
      qa: [
        ['What is tiered compilation?', 'The JIT first compiles a method quickly with few optimisations (tier 0), then recompiles methods that are called often with full optimisations (tier 1).'],
        ['Why might Native AOT break an app that uses reflection heavily?', 'AOT trims unused code and cannot generate code at run time, so types reached only through reflection or Reflection.Emit may be missing or unsupported.']
      ],
      related: ['native-aot-trimming', 'what-is-dotnet', 'source-generators']
    },
    {
      id: 'value-vs-reference',
      title: 'Value types and reference types',
      level: 1,
      tags: ['types', 'memory', 'struct', 'class'],
      summary: 'A variable of a **value type** (struct, enum, `int`) holds the data itself. A variable of a **reference type** (class, array, string, delegate) holds a reference to an object on the managed heap.',
      points: [
        'Assigning a value type copies the data; assigning a reference type copies the reference, so both variables point at the same object.',
        '"Value types live on the stack" is a simplification. Locals usually do, but a struct field inside a class lives on the heap with its object.',
        'Value types cannot be `null` unless you use `Nullable<T>` (`int?`).',
        'Converting a value type to `object` or an interface **boxes** it: a heap copy is allocated.',
        '`string` is a reference type with value-like behaviour: it is immutable and `==` compares contents.'
      ],
      code: [{ src: c`
struct PointS { public int X; }
class  PointC { public int X; }

var s1 = new PointS { X = 1 };
var s2 = s1;          // copies the data
s2.X = 99;
Console.WriteLine(s1.X); // 1

var c1 = new PointC { X = 1 };
var c2 = c1;          // copies the reference
c2.X = 99;
Console.WriteLine(c1.X); // 99, same object

object boxed = s1;    // boxing allocates a copy on the heap
` }],
      qa: [
        ['What happens when you assign one struct variable to another?', 'The whole value is copied. Changing one copy does not affect the other.'],
        ['Is it true that value types always live on the stack?', 'No. Where data lives depends on context: a struct field of a class lives on the heap, and captured or boxed values do too.']
      ],
      related: ['boxing-allocations', 'structs-records', 'garbage-collector']
    },
    {
      id: 'garbage-collector',
      title: 'Garbage collection',
      level: 3,
      tags: ['gc', 'memory', 'performance'],
      summary: 'The GC frees heap objects that are no longer reachable from roots (locals, statics, CPU registers, GC handles). It is generational because most objects die young.',
      points: [
        '**Gen 0** holds new objects and is collected often and cheaply. Survivors are promoted to **gen 1**, then **gen 2**.',
        'Objects of 85,000 bytes or more go to the **Large Object Heap**, which is collected with gen 2 and not compacted by default.',
        'The **Pinned Object Heap** (.NET 5+) holds objects allocated as pinned so they do not fragment the other heaps.',
        '**Workstation GC** suits desktop apps; **Server GC** (default for ASP.NET Core) uses a heap and thread per core for throughput. **DATAS** adapts server GC heap counts to load and is on by default in .NET 9+.',
        'Background GC collects gen 2 concurrently while your threads keep running.',
        'The best GC tuning is allocating less: avoid needless temporaries in hot paths, reuse buffers, and do not call `GC.Collect()`.'
      ],
      code: [{ src: c`
var before = GC.GetAllocatedBytesForCurrentThread();
var list = Enumerable.Range(0, 1_000).Select(i => i.ToString()).ToList();
var after = GC.GetAllocatedBytesForCurrentThread();
Console.WriteLine($"Allocated {after - before:N0} bytes");

Console.WriteLine($"Gen of list: {GC.GetGeneration(list)}");
Console.WriteLine($"Gen0 collections so far: {GC.CollectionCount(0)}");

var info = GC.GetGCMemoryInfo();
Console.WriteLine($"Heap size: {info.HeapSizeBytes / 1024 / 1024} MB");
` }, { name: 'App.csproj', lang: 'xml', src: c`
<PropertyGroup>
  <ServerGarbageCollection>true</ServerGarbageCollection>
  <ConcurrentGarbageCollection>true</ConcurrentGarbageCollection>
</PropertyGroup>
` }],
      warn: 'A static event, cache or dictionary that keeps references alive is the most common managed "memory leak". The GC cannot free what is still reachable.',
      qa: [
        ['Why is the .NET GC generational?', 'Most objects die young, so collecting the small gen 0 often is cheap and reclaims most garbage without scanning the whole heap.'],
        ['What size threshold sends an allocation to the LOH?', '85,000 bytes or more.']
      ],
      related: ['idisposable', 'array-pool-object-pool', 'diagnostics-tools', 'performance-mindset']
    },
    {
      id: 'idisposable',
      title: 'IDisposable and using',
      level: 2,
      tags: ['dispose', 'resources', 'using'],
      summary: 'The GC manages memory, not other resources. Types that hold file handles, sockets, database connections or timers implement `IDisposable` so you can release them deterministically.',
      points: [
        'Use a `using` declaration or block so `Dispose` runs even when an exception is thrown.',
        '`IAsyncDisposable` with `await using` releases resources that need async cleanup (streams that flush, DB connections).',
        'If your class owns a disposable field, implement `IDisposable` and dispose it. Seal the class to avoid the full virtual dispose pattern.',
        'Finalizers (`~MyType()`) are a last-resort safety net for unmanaged handles. Prefer wrapping handles in `SafeHandle` instead.',
        'In DI, the container disposes services it created. Do not dispose injected dependencies yourself.'
      ],
      code: [{ src: c`
// using declaration: disposed at the end of the enclosing scope
using var reader = new StreamReader("orders.csv");
string? header = reader.ReadLine();

// async disposal
await using var conn = new SqlConnection(connectionString);
await conn.OpenAsync();

// Owning a disposable resource
public sealed class ReportWriter : IDisposable
{
    private readonly FileStream _file = File.Create("report.txt");
    private bool _disposed;

    public void Write(string line)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        var bytes = Encoding.UTF8.GetBytes(line + Environment.NewLine);
        _file.Write(bytes);
    }

    public void Dispose()
    {
        if (_disposed) return;
        _file.Dispose();
        _disposed = true;
    }
}
` }],
      warn: 'Do not wrap `HttpClient` in `using` per request. Disposing it closes pooled connections and can exhaust sockets; use `IHttpClientFactory` or one long-lived instance.',
      qa: [
        ['Why does IDisposable exist if .NET has a garbage collector?', 'The GC only reclaims memory, and only at a time it chooses. Handles, sockets and connections need deterministic release, which Dispose provides.'],
        ['When do you need a finalizer?', 'Almost never: only when directly holding an unmanaged resource. Wrap it in a SafeHandle instead, which has its own finalizer.']
      ],
      related: ['garbage-collector', 'httpclient-factory', 'dependency-injection']
    },
    {
      id: 'exceptions',
      title: 'Exceptions',
      level: 1,
      tags: ['errors', 'try catch'],
      summary: 'Exceptions report failures that the current code cannot handle. Catch them only where you can do something useful: recover, add context, or translate them at a boundary.',
      points: [
        'Use `throw;` to rethrow and keep the original stack trace. `throw ex;` resets it.',
        'Exception filters (`catch (HttpRequestException e) when (e.StatusCode == ...)`) decide without unwinding the stack.',
        'Guard arguments with throw helpers: `ArgumentNullException.ThrowIfNull(x)`, `ArgumentOutOfRangeException.ThrowIfNegative(n)`, `ArgumentException.ThrowIfNullOrWhiteSpace(s)`.',
        '`finally` always runs; `using` is shorthand for try/finally plus Dispose.',
        'Exceptions are slow compared with normal returns. For expected outcomes such as validation failures, return a result instead (`TryParse`, a Result type).'
      ],
      code: [{ src: c`
public decimal ParsePrice(string? raw)
{
    ArgumentException.ThrowIfNullOrWhiteSpace(raw);

    if (!decimal.TryParse(raw, NumberStyles.Number, CultureInfo.InvariantCulture, out var price))
        throw new FormatException($"'{raw}' is not a valid price.");

    ArgumentOutOfRangeException.ThrowIfNegative(price);
    return price;
}

try
{
    await client.GetStringAsync(url);
}
catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.NotFound)
{
    logger.LogWarning("Not found: {Url}", url);
}
catch (Exception ex)
{
    logger.LogError(ex, "Download failed");
    throw;                       // keeps the stack trace
}

public sealed class InsufficientStockException(string sku, int requested)
    : Exception($"Only part of {requested} x {sku} is in stock.")
{
    public string Sku { get; } = sku;
}
` }],
      qa: [
        ['What is the difference between throw and throw ex?', '`throw;` rethrows the current exception with its original stack trace. `throw ex;` throws it again from here and loses where it originally came from.'],
        ['What is an exception filter?', 'A `when` clause on a catch block. It runs before the stack unwinds, and the catch only executes when the condition is true.']
      ],
      related: ['error-handling', 'result-pattern']
    }
  ]
});
