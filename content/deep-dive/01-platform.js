DN.deepDive({
  'what-is-dotnet': {
    details: [
      "When people say .NET they usually mean three things that ship together: a **runtime** that executes your program, a large **class library** that the program calls, and an **SDK** that turns your source code into something the runtime can load. You write C# (or F#, or VB), the compiler produces IL in a `.dll`, and the runtime turns that IL into machine code for whatever CPU it is running on.",
      "### Why there is a runtime at all",
      "The Common Language Runtime (CLR) is what makes C# a managed language. It allocates objects and frees them with a garbage collector, so you never call `free`. It checks every cast and array index, so memory corruption bugs turn into exceptions instead of silent damage. It compiles IL just in time, which means the same `Shop.Api.dll` runs on Windows x64, a Linux container on ARM64 and a MacBook, and the JIT can use CPU features (AVX-512, for example) that exist on the machine where it runs.",
      "### The editions you will meet",
      "**.NET Framework** (1.0 to 4.8.1) is the original, Windows-only edition built into Windows. It still runs a lot of line-of-business software, but it only receives security and reliability fixes. **.NET Core** started in 2016 as a cross-platform rewrite; from version 5 the 'Core' was dropped, so .NET 5, 6, 7 and so on are the one modern platform. If you start something new today, you target modern .NET. **.NET Standard** was a contract that let one library run on both Framework and Core; it is mostly of historical interest now, except for libraries that must still support .NET Framework.",
      "### Choosing a version",
      "A new major version arrives every November. Even-numbered releases are Long Term Support (three years of patches); odd-numbered releases are Standard Term Support (24 months). Most teams standardise on the current LTS for production services and move every two years; teams that want the latest performance work adopt each release. Monthly patch releases (10.0.1, 10.0.2 ...) carry security fixes, so keeping the runtime patched matters more than which major version you picked."
    ],
    examples: [
      c`
using System.Runtime.InteropServices;

// The runtime does work you never wrote: it loads assemblies, JIT-compiles, collects garbage
Console.WriteLine(RuntimeInformation.FrameworkDescription);   // .NET 10.0.0
Console.WriteLine(RuntimeInformation.RuntimeIdentifier);      // linux-arm64 inside a Graviton container
Console.WriteLine($"Heap: {GC.GetTotalMemory(false) / 1024} KB, gen 0 collections so far: {GC.CollectionCount(0)}");

// And it enforces type safety at run time
object fromCache = "order-1042";
int orderId = (int)fromCache;   // InvalidCastException, not a corrupted integer
`,
      c`
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Serialization;

// No NuGet packages needed: HTTP, JSON, hashing and file IO all come from the BCL
using var http = new HttpClient { BaseAddress = new Uri("https://api.github.com/") };
http.DefaultRequestHeaders.UserAgent.ParseAdd("release-watcher/1.0");

var latest = await http.GetFromJsonAsync<Release>("repos/dotnet/runtime/releases/latest");
var fingerprint = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(latest!.Tag)));
await File.WriteAllTextAsync("last-seen-release.txt", $"{latest.Tag} {latest.PublishedAt:u} {fingerprint[..12]}");

record Release(
    [property: JsonPropertyName("tag_name")] string Tag,
    [property: JsonPropertyName("published_at")] DateTimeOffset PublishedAt);
`,
      { lang: 'docker', src: c`
# Build stage: the SDK image has the compilers, MSBuild and NuGet (about 800 MB)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/Shop.Api/Shop.Api.csproj -c Release -o /app

# Runtime stage: the ASP.NET Core runtime only runs the app (about 220 MB)
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENTRYPOINT ["dotnet", "Shop.Api.dll"]
` },
      { lang: 'xml', src: c`
<!-- Shop.Contracts.csproj: a shared library that a new .NET 10 API uses
     and an old .NET Framework 4.8 back-office app still depends on -->
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFrameworks>net10.0;net48</TargetFrameworks>
    <LangVersion>latest</LangVersion>
  </PropertyGroup>

  <!-- .NET Framework has no built-in System.Text.Json, so only that build gets the package -->
  <ItemGroup Condition="'$(TargetFramework)' == 'net48'">
    <PackageReference Include="System.Text.Json" Version="10.0.0" />
  </ItemGroup>
</Project>
` },
      { name: 'global.json', lang: 'json', src: c`
// Pin the SDK so laptops and CI agents build with the same compiler.
// .NET 10 is LTS (supported until November 2028); .NET 11 is STS.
{
  "sdk": {
    "version": "10.0.100",
    "rollForward": "latestFeature"
  }
}
` }
    ]
  },

  'app-models': {
    details: [
      "Modern .NET is one platform with several application frameworks layered on top. They share the same runtime, the same base class library, the same C# language and the same NuGet ecosystem, so a validation library or a domain model you write once can be used by an API, a desktop client and a mobile app.",
      "### Web and cloud",
      "**ASP.NET Core** is the web stack: minimal APIs and controllers for HTTP APIs, Razor Pages and MVC for server-rendered sites, Blazor for interactive UI in C#, SignalR for real-time push, and gRPC for service-to-service calls. It runs in containers, on Linux or Windows, behind any reverse proxy. **Worker services** (the `worker` template) host long-running background processes such as queue consumers, and **Azure Functions** or **AWS Lambda** run .NET code on demand.",
      "### Desktop and mobile",
      "On Windows, **WPF** and **Windows Forms** are mature and still widely used for internal tools; **WinUI 3** is the newer native UI layer. **.NET MAUI** targets Android, iOS, macOS and Windows from one project. Community frameworks such as Avalonia and Uno Platform also run on Linux and the browser.",
      "### Everything else",
      "**Unity** uses C# for game scripting, **ML.NET** trains and runs machine-learning models, the `System.Device.Gpio` libraries drive hardware on a Raspberry Pi, and console apps (or single-file C# scripts) automate everyday chores. The practical lesson: learning the language and the base library pays off everywhere, and the framework you pick depends on where the code must run."
    ]
  },

  'dotnet-cli': {
    details: [
      "The `dotnet` command is the single entry point to the SDK. Visual Studio, Rider and VS Code all call the same commands underneath, which is why a build that works in the terminal works in CI. Learning the CLI means you can create, build, test and ship a solution on any machine with only the SDK installed.",
      "### How the commands fit together",
      "Most commands are thin wrappers around MSBuild. `dotnet build` runs restore (download packages) and then the Build target; `dotnet run` builds and launches; `dotnet test` builds and hands the test assemblies to the test platform; `dotnet publish` builds in a deployment-friendly layout. Each one accepts `-c Release` to choose the configuration and `-p:Name=Value` to set any MSBuild property, so anything you can put in a project file you can also override from the command line.",
      "### Discovering what is available",
      "`dotnet new list` shows installed templates, and `dotnet new install <package>` adds more (company templates, Aspire, and so on). `dotnet --info` prints the SDKs and runtimes on the machine, which is the first thing to run when a build behaves differently on two computers. Since .NET 10 many commands also have a noun-first form (`dotnet package add`, `dotnet reference add`) that reads more consistently; the older verb-first forms still work.",
      "### Automation",
      "Because everything is a command, CI pipelines are just these commands in order: restore, build with warnings as errors, test with a results logger, publish, then push a container or package. Global tools (`dotnet tool install -g dotnet-ef`) and local tools (a `.config/dotnet-tools.json` manifest restored with `dotnet tool restore`) extend the CLI with extra commands for the team."
    ],
    examples: [
      { lang: 'sh', src: c`
# A new shop solution: API, domain library and tests, wired together
dotnet new sln -n Shop                                  # creates Shop.slnx on the .NET 10 SDK
dotnet new webapi   -n Shop.Api    -o src/Shop.Api
dotnet new classlib -n Shop.Domain -o src/Shop.Domain
dotnet new xunit    -n Shop.Tests  -o tests/Shop.Tests

dotnet sln add src/Shop.Api src/Shop.Domain tests/Shop.Tests
dotnet add src/Shop.Api reference src/Shop.Domain
dotnet add tests/Shop.Tests reference src/Shop.Domain
` },
      { lang: 'sh', src: c`
dotnet build -c Release                                  # restore + compile every project
dotnet run --project src/Shop.Api                        # build, then start Kestrel
dotnet run --project src/Shop.Api -- --urls http://localhost:5080   # args after -- go to your app

dotnet watch --project src/Shop.Api
# dotnet watch: Hot reload enabled. Press "Ctrl + R" to restart.
# (edit OrdersEndpoints.cs and save)
# dotnet watch: Hot reload of changes succeeded.
` },
      { lang: 'sh', src: c`
dotnet test                                              # every test project in the solution
dotnet test --filter "FullyQualifiedName~Checkout"       # only tests in classes whose name contains Checkout
dotnet test --filter "Category=Integration"              # xUnit [Trait("Category", "Integration")]
dotnet test --logger trx --results-directory ./TestResults   # a report your CI server can display
` },
      { lang: 'sh', src: c`
# Framework-dependent: small output, needs the .NET runtime installed on the server
dotnet publish src/Shop.Api -c Release -o out/fdd

# Self-contained for a Linux VM that has no .NET installed
dotnet publish src/Shop.Api -c Release -r linux-x64 --self-contained -o out/linux

# One executable file you can copy with scp
dotnet publish src/Shop.Api -c Release -r linux-x64 --self-contained -p:PublishSingleFile=true -o out/single
ls out/single        # Shop.Api  appsettings.json  appsettings.Production.json
` },
      { lang: 'sh', src: c`
dotnet add src/Shop.Api package Serilog.AspNetCore
dotnet add src/Shop.Api package Microsoft.EntityFrameworkCore.SqlServer --version 10.0.0

dotnet list package --outdated
# Top-level Package                          Requested   Resolved   Latest
# > Microsoft.EntityFrameworkCore.SqlServer   10.0.0      10.0.0     10.0.1

dotnet list package --vulnerable --include-transitive    # run in CI and fail the build on findings
` }
    ]
  },

  'file-based-apps': {
    details: [
      "File-based apps (new in .NET 10) let you run a single `.cs` file with `dotnet run app.cs`. There is no project file, no `bin/obj` clutter in your folder and no `Main` method to write: the file uses top-level statements, and the SDK creates a hidden project for it behind the scenes. They are the C# answer to quick Python or Bash scripts.",
      "### Directives replace the project file",
      "Everything a `.csproj` normally says is written as `#:` directives at the top of the file. `#:package` pulls a NuGet package, `#:sdk` picks the SDK (the web SDK gives you ASP.NET Core), `#:property` sets any MSBuild property and `#:project` references another project. The directives are ignored by the C# compiler itself; the SDK reads them before compiling.",
      "### When they shine",
      "Use them for build and release scripts, data fixes, one-off migrations, quick API experiments, teaching and reproducing bugs. Because they are real C#, you get the compiler, IntelliSense and the whole NuGet ecosystem instead of a shell language. The build output is cached, so the second run starts quickly.",
      "### Things to know",
      "File-based apps publish with Native AOT by default, which matters if your script relies on reflection (turn it off with `#:property PublishAot=false`). Several `.cs` files in one folder are not compiled together; each file is its own app. When a script gains several files, tests or teammates, convert it to a normal project so it can live in a solution."
    ],
    examples: [
      c`
// webhook-tester.cs: a throwaway endpoint to inspect payment-provider callbacks
// Run with: dotnet run webhook-tester.cs
#:sdk Microsoft.NET.Sdk.Web
#:package Humanizer@2.14.1

using Humanizer;

var app = WebApplication.CreateBuilder(args).Build();

app.MapPost("/webhooks/payments", async (HttpRequest request) =>
{
    using var reader = new StreamReader(request.Body);
    var body = await reader.ReadToEndAsync();
    var signature = request.Headers["Stripe-Signature"].ToString();
    Console.WriteLine($"{DateTime.Now:T} got {body.Length.Bytes().Humanize()} signed={signature != ""}");
    return Results.Ok();
});

app.Run("http://localhost:5099");
`,
      c`
// sales-by-country.cs: pin the framework and disable AOT, because CsvHelper uses reflection
#:property TargetFramework=net10.0
#:property PublishAot=false
#:package CsvHelper@33.0.1

using System.Globalization;
using CsvHelper;

using var reader = new StreamReader(args.Length > 0 ? args[0] : "orders.csv");
using var csv = new CsvReader(reader, CultureInfo.InvariantCulture);

foreach (var g in csv.GetRecords<OrderRow>().GroupBy(o => o.Country).OrderByDescending(g => g.Sum(o => o.Total)))
    Console.WriteLine($"{g.Key,-4} {g.Count(),6} orders {g.Sum(o => o.Total),12:N2}");

record OrderRow(string OrderId, string Country, decimal Total);
`,
      c`
#!/usr/bin/env dotnet
// prune-logs.cs: delete application logs older than N days (default 14)
// chmod +x prune-logs.cs && ./prune-logs.cs 30

var days = args.Length > 0 ? int.Parse(args[0]) : 14;
var cutoff = DateTime.UtcNow.AddDays(-days);
var freed = 0L;

foreach (var file in new DirectoryInfo("/var/log/shop").EnumerateFiles("*.log"))
{
    if (file.LastWriteTimeUtc >= cutoff) continue;
    freed += file.Length;
    file.Delete();
}
Console.WriteLine($"Freed {freed / 1_048_576.0:F1} MB");
`,
      { lang: 'sh', src: c`
dotnet project convert sales-by-country.cs
# Creates sales-by-country/ containing:
#   sales-by-country.csproj   <TargetFramework>net10.0</TargetFramework>
#                             <PublishAot>false</PublishAot>
#                             <PackageReference Include="CsvHelper" Version="33.0.1" />
#   sales-by-country.cs       the same code, without the #: directives

dotnet sln Tools.slnx add sales-by-country/sales-by-country.csproj
` }
    ]
  },

  'sdk-style-projects': {
    details: [
      "A `.csproj` file is an MSBuild script. Modern projects use the **SDK style**: the first line, `<Project Sdk=\"Microsoft.NET.Sdk\">`, imports hundreds of default targets and properties, so the file itself only lists what is different about your project. All `.cs` files under the folder are compiled automatically; you no longer list them one by one.",
      "### Properties, items and targets",
      "MSBuild has three building blocks. **Properties** are named values (`TargetFramework`, `Nullable`, `Version`) set in a `PropertyGroup`. **Items** are lists of inputs (`Compile`, `PackageReference`, `ProjectReference`, `Content`) in an `ItemGroup`. **Targets** are the steps (Restore, Build, Publish, Pack) that read properties and items. Conditions such as `Condition=\"'$(Configuration)' == 'Release'\"` let you vary any of them.",
      "### Sharing settings across a solution",
      "MSBuild walks up the folder tree looking for `Directory.Build.props` (imported early) and `Directory.Build.targets` (imported late), so one file at the repository root can set the framework, nullable, analyzers and package metadata for every project. **Central Package Management** does the same for NuGet versions with `Directory.Packages.props`, which ends the 'three projects use three versions of the same package' problem.",
      "### Reading the build",
      "When a build surprises you, `dotnet build -v:detailed` shows the evaluated properties, and `dotnet msbuild -preprocess:full.xml` writes the whole imported project to one file so you can see where a value comes from. A binary log (`dotnet build -bl`) opened in the MSBuild Structured Log Viewer is the most effective way to debug a build."
    ],
    examples: [
      { lang: 'xml', src: c`
<!-- Shop.Contracts.csproj: published as a package used by a .NET 10 API and a .NET 8 worker -->
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <!-- Builds bin/Release/net10.0 and bin/Release/net8.0; dotnet pack puts both in one .nupkg -->
    <TargetFrameworks>net10.0;net8.0</TargetFrameworks>
  </PropertyGroup>

  <!-- The net8.0 build gets a newer System.Text.Json than the one in the .NET 8 runtime -->
  <ItemGroup Condition="'$(TargetFramework)' == 'net8.0'">
    <PackageReference Include="System.Text.Json" Version="10.0.0" />
  </ItemGroup>
</Project>
` },
      { lang: 'xml', src: c`
<PropertyGroup>
  <Nullable>enable</Nullable>                            <!-- warn when a null could be dereferenced -->
  <ImplicitUsings>enable</ImplicitUsings>                <!-- System, System.Linq, System.Net.Http ... -->
  <LangVersion>latest</LangVersion>
  <TreatWarningsAsErrors>true</TreatWarningsAsErrors>    <!-- a new warning fails the build -->
  <WarningsNotAsErrors>CS0618</WarningsNotAsErrors>      <!-- [Obsolete] stays a warning during a migration -->
  <AnalysisLevel>latest-recommended</AnalysisLevel>      <!-- turn on the recommended CA rules -->
</PropertyGroup>
` },
      { name: 'Directory.Build.props', lang: 'xml', src: c`
<!-- At the repository root: imported by every project in every subfolder -->
<Project>
  <PropertyGroup>
    <TargetFramework>net10.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <Company>Contoso Retail</Company>
    <TreatWarningsAsErrors Condition="'$(CI)' == 'true'">true</TreatWarningsAsErrors>
  </PropertyGroup>

  <!-- Test projects get xUnit's namespace without a using in every file -->
  <ItemGroup Condition="$(MSBuildProjectName.EndsWith('.Tests'))">
    <Using Include="Xunit" />
  </ItemGroup>
</Project>
` },
      { name: 'Directory.Packages.props', lang: 'xml', src: c`
<Project>
  <PropertyGroup>
    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>
  </PropertyGroup>
  <ItemGroup>
    <PackageVersion Include="Microsoft.EntityFrameworkCore.SqlServer" Version="10.0.0" />
    <PackageVersion Include="Microsoft.Extensions.Http.Resilience" Version="10.0.0" />
    <PackageVersion Include="Serilog.AspNetCore" Version="9.0.0" />
  </ItemGroup>
</Project>

<!-- Then, in Shop.Api.csproj, references carry no version: -->
<!-- <PackageReference Include="Microsoft.EntityFrameworkCore.SqlServer" /> -->
` },
      { lang: 'xml', src: c`
<!-- Shop.Api.csproj: the API depends on the domain project -->
<ItemGroup>
  <ProjectReference Include="..\Shop.Domain\Shop.Domain.csproj" />
</ItemGroup>

<!-- Shop.Domain.csproj: keep pricing rules internal, but let the test project call them -->
<ItemGroup>
  <InternalsVisibleTo Include="Shop.Domain.Tests" />
</ItemGroup>
` }
    ]
  },

  'nuget': {
    details: [
      "NuGet is .NET's package manager. A package is a zip file (`.nupkg`) containing compiled assemblies for one or more target frameworks, plus metadata: id, version, dependencies, licence and readme. `nuget.org` hosts the public packages; companies run private feeds on Azure Artifacts, GitHub Packages, Artifactory or a simple folder.",
      "### How restore works",
      "When you build, the Restore step reads every `PackageReference`, downloads the packages into the global cache (`~/.nuget/packages`) and resolves the full dependency graph, including packages your packages depend on. The result is written to `obj/project.assets.json`, which the compiler reads to find assembly paths. Packages are shared between all projects on the machine, so a second project using the same version downloads nothing.",
      "### Versions and conflicts",
      "NuGet uses semantic versioning: major for breaking changes, minor for features, patch for fixes. A plain `Version=\"9.0.0\"` is a minimum, and NuGet deliberately chooses the **lowest** version that satisfies all constraints, which makes restores predictable. If two packages need different versions of the same dependency, the nearest one in the graph wins; if that would downgrade something, you get warning NU1605. The fix is usually to reference the higher version directly.",
      "### Supply-chain hygiene",
      "Packages run code in your process, so treat them like any dependency: prefer well-maintained packages, check licences (several popular libraries moved to commercial licences in 2025), audit vulnerabilities (`NuGetAudit` warns during restore), use package source mapping when you have private feeds, and commit lock files when you need bit-for-bit reproducible builds."
    ],
    examples: [
      { lang: 'xml', src: c`
<ItemGroup>
  <!-- Minimum version: restore picks 9.0.0 even if 9.4.1 is available -->
  <PackageReference Include="Serilog.AspNetCore" Version="9.0.0" />

  <!-- Exact pin: only 13.0.3 (rarely needed) -->
  <PackageReference Include="Newtonsoft.Json" Version="[13.0.3]" />

  <!-- Range: any 8.x, never 9.0 -->
  <PackageReference Include="Polly" Version="[8.0.0,9.0.0)" />

  <!-- Floating: newest 10.0.* at restore time; convenient, but builds are not reproducible -->
  <PackageReference Include="Microsoft.Extensions.Http.Resilience" Version="10.0.*" />
</ItemGroup>
` },
      { lang: 'sh', src: c`
dotnet list src/Shop.Api package --include-transitive
#    Top-level Package                Requested   Resolved
#    > Serilog.AspNetCore             9.0.0       9.0.0
#
#    Transitive Package               Resolved
#    > Serilog                        4.2.0
#    > Serilog.Extensions.Hosting     9.0.0
#    > Serilog.Sinks.Console          6.0.0

# Why is this package in my build at all?
dotnet nuget why src/Shop.Api Serilog.Sinks.Console
` },
      { name: 'nuget.config', lang: 'xml', src: c`
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <packageSources>
    <clear />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />
    <add key="contoso" value="https://pkgs.dev.azure.com/contoso/_packaging/internal/nuget/v3/index.json" />
  </packageSources>

  <!-- Contoso.* may ONLY come from the private feed. If someone publishes
       "Contoso.Billing" on nuget.org, restore will never pick it up. -->
  <packageSourceMapping>
    <packageSource key="contoso">
      <package pattern="Contoso.*" />
    </packageSource>
    <packageSource key="nuget.org">
      <package pattern="*" />
    </packageSource>
  </packageSourceMapping>
</configuration>
` },
      { name: 'Directory.Build.props', lang: 'xml', src: c`
<Project>
  <PropertyGroup>
    <!-- Writes packages.lock.json next to each project; commit it -->
    <RestorePackagesWithLockFile>true</RestorePackagesWithLockFile>
    <!-- On CI, fail if the lock file is stale instead of quietly resolving new versions -->
    <RestoreLockedMode Condition="'$(CI)' == 'true'">true</RestoreLockedMode>
  </PropertyGroup>
</Project>
` },
      { lang: 'sh', src: c`
# Shop.Contracts.csproj sets PackageId, Description, PackageReadmeFile and RepositoryUrl
dotnet pack src/Shop.Contracts -c Release -o ./artifacts -p:Version=2.3.0
# artifacts/Contoso.Shop.Contracts.2.3.0.nupkg
# artifacts/Contoso.Shop.Contracts.2.3.0.snupkg   (debug symbols)

dotnet nuget push "./artifacts/*.nupkg" --source contoso --api-key az
` }
    ]
  },

  'assemblies-namespaces': {
    details: [
      "An **assembly** is the unit the runtime loads, versions and secures: in practice a `.dll` (or the `.dll` behind an executable). It contains IL code, **metadata** tables describing every type, method, field and attribute, and a **manifest** listing its name, version and the other assemblies it references. Metadata is what makes reflection, IntelliSense, serializers and DI containers possible: they read the type information straight out of the file.",
      "### Namespaces are just names",
      "A **namespace** is a naming prefix that organises types; it has no runtime existence of its own. Namespaces and assemblies are independent: `System.Collections.Generic` types live in several assemblies, and one assembly can declare many namespaces. Convention is to mirror the folder structure (`Shop.Domain/Orders/Order.cs` declares `namespace Shop.Domain.Orders;`), and to use file-scoped namespaces to save one level of indentation.",
      "### Access modifiers are the real boundary",
      "`public` types form the contract of an assembly; `internal` types are visible only inside the same assembly (or to friends named with `InternalsVisibleTo`). Inside a type, `private` is the default, `protected` adds derived classes, `private protected` means derived classes in the same assembly, and `protected internal` means either. Since C# 11 the `file` modifier hides a type to a single source file, which is useful for source generators.",
      "### Designing a library surface",
      "Every public type is a promise you must keep across versions, so libraries expose a small public API (interfaces, options classes, extension methods for registration) and keep implementations internal. That lets you rename, split or rewrite internals in a minor release without breaking anyone."
    ],
    examples: [
      c`
using System.Reflection;

// Every type and member is described in the assembly's metadata, readable at run time
Assembly domain = typeof(Shop.Domain.Orders.Order).Assembly;
Console.WriteLine(domain.GetName());   // Shop.Domain, Version=1.4.0.0, Culture=neutral, PublicKeyToken=null

foreach (var type in domain.GetExportedTypes().Where(t => t.Namespace == "Shop.Domain.Orders"))
{
    var methods = type.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly);
    Console.WriteLine($"{type.Name,-20} {methods.Length} public methods");
}
// This is exactly how ASP.NET Core finds your controllers and how EF Core finds entity types.
`,
      c`
// One namespace, two assemblies:
Console.WriteLine(typeof(HttpClient).Assembly.GetName().Name);                 // System.Net.Http
Console.WriteLine(typeof(System.Net.Http.Json.JsonContent).Assembly.GetName().Name); // System.Net.Http.Json

// Your own solution can do the same. Two files in two projects:
//   Shop.Domain/Orders/Order.cs                -> namespace Shop.Orders; public sealed class Order
//   Shop.Infrastructure/Orders/OrderRepo.cs    -> namespace Shop.Orders; internal sealed class OrderRepository
// Callers write "using Shop.Orders;" and never need to know which assembly a type came from.
`,
      c`
class PriceCalculator                 // no modifier: internal to this assembly
{
    decimal _vatRate = 0.21m;         // no modifier: private
    decimal Gross(decimal net) => Math.Round(net * (1 + _vatRate), 2);   // private too

    public decimal Quote(decimal net) => Gross(net);   // public member, but its type is internal
}

// In Shop.Api (a different assembly):
// var calc = new PriceCalculator();
// error CS0122: 'PriceCalculator' is inaccessible due to its protection level
`,
      c`
// Shop.Payments library: a small public surface, everything else internal
public interface IPaymentGateway
{
    Task<PaymentResult> ChargeAsync(Money amount, string cardToken, CancellationToken ct);
}

public sealed record PaymentResult(bool Succeeded, string? DeclineReason);

internal sealed class StripeGateway(HttpClient http) : IPaymentGateway
{
    public Task<PaymentResult> ChargeAsync(Money amount, string cardToken, CancellationToken ct) =>
        throw new NotImplementedException();   // free to rewrite in any release: nobody outside can see it
}

public static class PaymentsServiceCollectionExtensions
{
    public static IServiceCollection AddPayments(this IServiceCollection services) =>
        services.AddHttpClient<IPaymentGateway, StripeGateway>().Services;
}
`
    ]
  },

  'compilation-pipeline': {
    details: [
      "C# goes through two compilers. At build time, **Roslyn** compiles your source to **IL** (intermediate language), a CPU-independent instruction set, and stores it in the assembly with metadata. At run time, the **JIT** (RyuJIT) compiles each method's IL to native machine code the first time the method is called. This split is what gives .NET portability and lets the JIT optimise for the exact machine and the actual behaviour of the program.",
      "### Tiers: fast startup, then fast code",
      "Compiling every method with full optimisation would slow startup, so the JIT uses **tiered compilation**. A method is first compiled quickly at tier 0 with almost no optimisation. The runtime counts calls; once a method is called about 30 times, it is queued for a background tier-1 recompile with full optimisation, and callers are switched to the new code. Methods with loops start at tier 0 too, and **on-stack replacement** moves a running loop to optimised code.",
      "### Profile-guided optimisation",
      "Because tier 0 runs first, it can collect a profile: which types actually show up at an interface call, which branches are taken. **Dynamic PGO** feeds that into tier 1, so the optimised code can inline the common case of a virtual call (guarded devirtualisation), lay out hot branches first and remove casts. This is a large part of why each .NET release gets faster without code changes.",
      "### Compiling ahead of time",
      "**ReadyToRun** (R2R) adds precompiled native code to assemblies at publish time to reduce JIT work at startup; the IL stays, so hot methods can still be rejitted with PGO. **Native AOT** goes further and produces a single native executable with no JIT at all: startup in milliseconds and a small memory footprint, ideal for CLI tools, serverless functions and small containers. The price is that everything must be known at build time, so reflection-heavy code and runtime code generation need source generators instead."
    ],
    examples: [
      c`
using System.Diagnostics;
using System.Security.Cryptography;

// Watch tiering: the same method gets faster once the background tier-1 compile lands
byte[] payload = RandomNumberGenerator.GetBytes(4096);
var sw = new Stopwatch();

for (int round = 1; round <= 5; round++)
{
    sw.Restart();
    for (int i = 0; i < 1_000; i++) Checksum(payload);
    Console.WriteLine($"round {round}: {sw.Elapsed.TotalMicroseconds,6:F0} µs");
    Thread.Sleep(200);    // give the tier-1 compiler time to finish
}
// Typical: round 1 ~ 4000 µs (tier 0) ... round 3+ ~ 900 µs (tier 1)

static int Checksum(ReadOnlySpan<byte> data)
{
    int hash = 17;
    foreach (byte b in data) hash = unchecked(hash * 31 + b);
    return hash;
}
`,
      c`
public interface IDiscountRule { decimal Apply(Cart cart); }

public sealed class Checkout(IReadOnlyList<IDiscountRule> rules)
{
    public decimal Total(Cart cart)
    {
        decimal total = cart.Subtotal;
        foreach (var rule in rules)
            total -= rule.Apply(cart);     // an interface call...
        return total;
    }
}

// ...but in production 95% of calls hit LoyaltyDiscount, so PGO makes tier 1 behave like:
//   if (rule.GetType() == typeof(LoyaltyDiscount)) total -= /* inlined LoyaltyDiscount.Apply */;
//   else total -= rule.Apply(cart);
// Inspect it: DOTNET_JitDisasm="Total" dotnet run -c Release
`,
      { lang: 'xml', src: c`
<!-- Shop.Api.csproj: precompile so the first requests after a deploy are not slowed by the JIT -->
<PropertyGroup>
  <PublishReadyToRun>true</PublishReadyToRun>
  <!-- R2R code is specific to an OS and CPU, so a runtime identifier is required -->
  <RuntimeIdentifier>linux-x64</RuntimeIdentifier>
</PropertyGroup>
<!-- Assemblies grow (IL + native code), startup JIT time drops; hot methods are still
     recompiled at tier 1 with PGO, so steady-state speed is unchanged. -->
` },
      c`
// Program.cs of an AOT-friendly API (dotnet new webapiaot): no reflection at run time
using System.Text.Json.Serialization;

var builder = WebApplication.CreateSlimBuilder(args);
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.TypeInfoResolverChain.Insert(0, ShopJsonContext.Default));

var app = builder.Build();
app.MapGet("/products/{id:int}", (int id) => new Product(id, "Espresso beans 1 kg", 18.90m));
app.Run();

public record Product(int Id, string Name, decimal Price);

[JsonSerializable(typeof(Product))]
internal partial class ShopJsonContext : JsonSerializerContext { }

// csproj: <PublishAot>true</PublishAot>
// dotnet publish -c Release -r linux-x64   ->  one native file, starts in tens of milliseconds
`,
      c`
using System.Globalization;

// import-payments.cs: the top-level code runs once, so call counting never promotes it.
// Without OSR this loop would run unoptimised tier-0 code for the whole 2 GB file.
long cents = 0;
foreach (var line in File.ReadLines("payments-2026.csv").Skip(1))
{
    var amount = line.AsSpan(line.LastIndexOf(',') + 1);
    cents += (long)(decimal.Parse(amount, CultureInfo.InvariantCulture) * 100);
}
Console.WriteLine($"Total settled: {cents / 100m:N2}");
// The JIT puts a counter in the loop; after enough iterations it jumps
// into an optimised copy of the method while it is still running.
`
    ]
  },

  'value-vs-reference': {
    details: [
      "Every .NET type is either a **value type** or a **reference type**, and the difference decides what a variable holds. A variable of a value type (`int`, `decimal`, `DateTime`, any `struct` or `enum`) contains the data itself. A variable of a reference type (`string`, arrays, any `class`, `record`, delegate or interface-typed variable) contains a reference: an address of an object on the managed heap.",
      "### Copy semantics drive behaviour",
      "Assignment, passing an argument and returning a value all copy the variable. For a value type that copies the data, so the callee gets its own independent copy; for a reference type it copies the reference, so caller and callee share one object. This is why mutating a `List<T>` passed into a method is visible to the caller, while mutating a struct parameter is not. `ref`, `out` and `in` parameters pass the variable itself instead of a copy.",
      "### Where things live",
      "Objects of reference types are always allocated on the heap and cleaned up by the GC. Value types live wherever their container lives: a local in a stack frame (or a CPU register), a field inside a heap object, or an element inside an array. So 'value types are on the stack' is a rule of thumb about locals, not a law; what matters for performance is that value types do not need their own heap allocation.",
      "### Choosing struct or class",
      "Use a `struct` (ideally a `readonly struct` or `readonly record struct`) for small, immutable values that represent a single thing: money, coordinates, an identifier, a date range. Keep them small (around 16 bytes or less), because they are copied on every assignment. Use a class for anything with identity, a lifecycle or significant size. Watch for **boxing**, which silently turns a value into a heap object when you treat it as `object` or as an interface."
    ],
    examples: [
      c`
public struct Money { public decimal Amount; public string Currency; }
public class Basket { public decimal Total; }

var price = new Money { Amount = 10m, Currency = "EUR" };
var salePrice = price;              // copies the whole struct
salePrice.Amount = 8m;
Console.WriteLine(price.Amount);    // 10: the original value is untouched

var basket = new Basket { Total = 10m };
var sameBasket = basket;            // copies only the reference
sameBasket.Total = 8m;
Console.WriteLine(basket.Total);    // 8: both variables point to one object
`,
      c`
public readonly record struct GeoPoint(double Lat, double Lng);   // 16 bytes, a value type

public sealed class Warehouse
{
    public required string Code { get; init; }
    public GeoPoint Location { get; init; }   // stored inline inside each Warehouse object, on the heap
}

void PlanRoute()
{
    var depot = new GeoPoint(52.37, 4.89);           // a local: in the stack frame or a register
    var amsterdam = new Warehouse { Code = "AMS-1", Location = depot };   // copied into a heap object
    var stops = new GeoPoint[120];                   // one heap array holding 120 structs back to back
}
`,
      c`
public sealed class Shipment
{
    public DateTimeOffset CreatedAt { get; init; }
    public DateTimeOffset? DeliveredAt { get; set; }      // Nullable<DateTimeOffset>: null until delivered
}

var shipment = new Shipment { CreatedAt = DateTimeOffset.UtcNow };
// DateTimeOffset when = null;   // error CS0037: cannot convert null to a non-nullable value type

string status = shipment.DeliveredAt is { } at ? $"Delivered {at:d}" : "In transit";
TimeSpan? leadTime = shipment.DeliveredAt - shipment.CreatedAt;   // lifted: null if either side is null
Console.WriteLine(leadTime?.TotalHours ?? 0);
`,
      c`
int orderId = 1042;
decimal total = 99.50m;

object asObject = orderId;           // box: a new heap object holding a copy of 1042
IComparable asInterface = total;     // box again: interfaces on structs also box
int back = (int)asObject;            // unbox: a type check plus a copy

// Classic ILogger extension methods take params object?[], so both values are boxed per call:
logger.LogInformation("Order {OrderId} total {Total}", orderId, total);

// The source-generated version takes typed parameters: no boxing, no array
public static partial class Log
{
    [LoggerMessage(Level = LogLevel.Information, Message = "Order {OrderId} total {Total}")]
    public static partial void OrderTotal(ILogger logger, int orderId, decimal total);
}
`,
      c`
string sku = "BEANS-1KG";
string lower = sku.ToLowerInvariant();     // returns a NEW string; sku is unchanged

string a = "order-" + 1042;
string b = $"order-{1042}";
Console.WriteLine(a == b);                  // True: == compares the characters
Console.WriteLine(ReferenceEquals(a, b));   // False: two separate objects

// User input: state the comparison rules explicitly
bool valid = string.Equals(couponCode, "WELCOME10", StringComparison.OrdinalIgnoreCase);
`
    ]
  },

  'garbage-collector': {
    details: [
      "The garbage collector (GC) frees memory that your program can no longer reach. Allocation is extremely cheap: the runtime bumps a pointer in a per-thread allocation context. The cost comes later, when the GC must find which objects are still alive. It does that by starting from **roots** (static fields, locals on every thread's stack, CPU registers, GC handles) and marking everything reachable; the rest is garbage.",
      "### Generations",
      "Most objects die young: a request's DTOs, a LINQ iterator, a formatted string. The GC exploits this by dividing the heap into generations. Gen 0 is collected often and cheaply because it is small and mostly dead. Objects that survive move up to gen 1 and then gen 2, which is collected much less often. A gen 0 collection only has to look at gen 0 plus the few older objects that point into it (tracked with a card table), which is why it typically takes well under a millisecond.",
      "### Compaction and special heaps",
      "After marking, the GC usually **compacts**: it slides live objects together and updates every reference, which removes fragmentation and keeps allocation fast. Very large objects (85,000 bytes or more) go to the Large Object Heap, which is not compacted by default because copying them is expensive. Objects that must not move (buffers handed to native code) can be pinned, or better, allocated on the Pinned Object Heap.",
      "### Modes and what to tune",
      "Workstation GC uses one heap and suits desktop apps and small containers; Server GC uses one heap per core and dedicated GC threads for throughput, and is the default for ASP.NET Core. Background GC lets gen 2 collections run concurrently with your code. In practice the most effective tuning is not a setting at all: allocate less on hot paths, reuse buffers, avoid holding references longer than needed (static caches that only grow are a classic leak), and measure with `dotnet-counters` before changing configuration."
    ],
    examples: [
      c`
var cart = new Cart(customerId: 77);                 // allocated in gen 0
Console.WriteLine(GC.GetGeneration(cart));           // 0

GC.Collect(0);                                       // demo only: cart survives because we still reference it
Console.WriteLine(GC.GetGeneration(cart));           // 1
GC.Collect(1);
Console.WriteLine(GC.GetGeneration(cart));           // 2: now treated as long-lived

// In a real service, read the counters instead of forcing collections:
Console.WriteLine($"gen0={GC.CollectionCount(0)} gen1={GC.CollectionCount(1)} gen2={GC.CollectionCount(2)}");
// or from outside the process: dotnet-counters monitor -n Shop.Api System.Runtime
`,
      c`
using System.Buffers;

byte[] thumbnail = new byte[84_000];     // a normal gen 0 allocation
byte[] photo     = new byte[85_000];     // goes straight to the Large Object Heap
Console.WriteLine(GC.GetGeneration(thumbnail));   // 0
Console.WriteLine(GC.GetGeneration(photo));       // 2: the LOH is collected together with gen 2

// An upload endpoint that allocates a fresh 1 MB array per request churns the LOH.
// Renting from the shared pool reuses the same few buffers:
byte[] buffer = ArrayPool<byte>.Shared.Rent(1024 * 1024);
try
{
    int read = await request.Body.ReadAsync(buffer, ct);
    await blobStore.UploadAsync(buffer.AsMemory(0, read), ct);
}
finally
{
    ArrayPool<byte>.Shared.Return(buffer);
}
`,
      c`
// A TCP gateway keeps each connection's receive buffer pinned while native code fills it.
// Allocating on the Pinned Object Heap keeps these buffers out of the way of compaction.
public sealed class Connection
{
    private readonly byte[] _receive = GC.AllocateUninitializedArray<byte>(16 * 1024, pinned: true);

    public unsafe int Decode()
    {
        fixed (byte* p = _receive)                 // free: the array is already pinned
            return NativeCodec.decode_frame(p, _receive.Length);
    }
}
`,
      { lang: 'xml', src: c`
<!-- InvoiceWorker.csproj: a queue consumer in a 1-CPU container. Workstation GC uses less memory. -->
<PropertyGroup>
  <ServerGarbageCollector>false</ServerGarbageCollector>
  <ConcurrentGarbageCollection>true</ConcurrentGarbageCollection>
</PropertyGroup>

<!-- Shop.Api.csproj: ASP.NET Core already defaults to Server GC; DATAS is on by default in .NET 9+
     and shrinks the number of heaps when traffic is low. 0 turns DATAS off. -->
<PropertyGroup>
  <ServerGarbageCollector>true</ServerGarbageCollector>
  <GarbageCollectionAdaptationMode>1</GarbageCollectionAdaptationMode>
</PropertyGroup>
` },
      c`
using System.Runtime;

Console.WriteLine(GCSettings.IsServerGC);    // True in an ASP.NET Core app
Console.WriteLine(GCSettings.LatencyMode);   // Interactive: background (concurrent) GC is enabled

// For a short latency-critical window, ask the GC to avoid blocking gen 2 collections
GCSettings.LatencyMode = GCLatencyMode.SustainedLowLatency;
try
{
    await auctionService.CloseBiddingAsync(auctionId, ct);
}
finally
{
    GCSettings.LatencyMode = GCLatencyMode.Interactive;
}
`,
      c`
using System.Globalization;

// Before: Split allocates an array plus one string per column, for every CSV line.
// At 50,000 lines per second that is a gen 0 collection every few milliseconds.
static decimal ParseTotal(string line) =>
    decimal.Parse(line.Split(',')[3], CultureInfo.InvariantCulture);

// After: slice a span over the existing string; zero allocations per line
static decimal ParseTotalFast(string line)
{
    ReadOnlySpan<char> rest = line;
    for (int i = 0; i < 3; i++) rest = rest[(rest.IndexOf(',') + 1)..];
    int end = rest.IndexOf(',');
    return decimal.Parse(end < 0 ? rest : rest[..end], CultureInfo.InvariantCulture);
}
`
    ]
  },

  'idisposable': {
    details: [
      "The GC reclaims memory, but it knows nothing about other resources: file handles, sockets, database connections, locks, timers, native memory. Those are scarce and must be released promptly, not whenever the GC happens to run. `IDisposable` is the convention for that: a type that holds such a resource exposes a `Dispose()` method, and the code that owns the object calls it when done.",
      "### using makes it exception-safe",
      "A `using` statement or declaration compiles to `try`/`finally` with `Dispose()` in the `finally`, so the resource is released even if an exception is thrown. A `using var` declaration disposes at the end of the enclosing scope, which keeps code flat; a `using (...) { }` block is still useful when you want to release the resource before the rest of the method runs. Objects are disposed in reverse order of declaration.",
      "### Async cleanup",
      "Some resources need asynchronous work to close properly: flushing a buffered stream to network storage, rolling back a database transaction, sending a close frame on a WebSocket. Those types implement `IAsyncDisposable`, and you release them with `await using` so the cleanup does not block a thread.",
      "### Ownership is the rule",
      "Whoever creates a disposable object owns it and disposes it. If your class creates and stores a disposable in a field, your class owns it and should itself implement `IDisposable`. If the object was handed to you (constructor injection, a method parameter), you do not own it and must not dispose it. Finalizers exist only as a backstop for unmanaged handles; in modern code you wrap such handles in a `SafeHandle` subclass and never write a finalizer yourself."
    ],
    examples: [
      c`
using System.Security.Cryptography;

public static string Sha256OfFile(string path)
{
    using var stream = File.OpenRead(path);               // closed when the method exits
    using var sha = SHA256.Create();
    return Convert.ToHexString(sha.ComputeHash(stream));  // if this throws, both are still disposed
}

// Block form: release the lock file before the slow part of the job
using (var lockFile = File.Open("nightly-import.lock", FileMode.CreateNew))
{
    ImportSupplierPrices();          // a second instance fails on CreateNew instead of double-importing
}
SendSummaryEmail();                  // the lock file is already closed here
`,
      c`
await using var connection = new SqlConnection(connectionString);
await connection.OpenAsync(ct);
await using var tx = await connection.BeginTransactionAsync(ct);

await using (var cmd = new SqlCommand("UPDATE Stock SET Qty = Qty - @n WHERE Sku = @sku", connection, (SqlTransaction)tx))
{
    cmd.Parameters.AddWithValue("@n", quantity);
    cmd.Parameters.AddWithValue("@sku", sku);
    await cmd.ExecuteNonQueryAsync(ct);
}

await tx.CommitAsync(ct);
// If anything above throws, DisposeAsync rolls the transaction back
// and returns the connection to the pool without blocking a thread.
`,
      c`
// Watches a folder for supplier invoices. It creates the watcher, so it owns and disposes it.
public sealed class InvoiceInbox : IDisposable
{
    private readonly FileSystemWatcher _watcher;
    private readonly CancellationTokenSource _stopping = new();

    public InvoiceInbox(string folder, Func<string, CancellationToken, Task> onInvoice)
    {
        _watcher = new FileSystemWatcher(folder, "*.pdf") { EnableRaisingEvents = true };
        _watcher.Created += async (_, e) => await onInvoice(e.FullPath, _stopping.Token);
    }

    public void Dispose()        // sealed class: no virtual Dispose(bool) and no finalizer needed
    {
        _stopping.Cancel();
        _watcher.Dispose();
        _stopping.Dispose();
    }
}
`,
      c`
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

// Usage: closed by Dispose, or by SafeHandle's own finalizer if someone forgets
using PrinterHandle printer = NativeMethods.printer_open("/dev/usb/lp0");

// SafeHandle supplies the finalizer and the thread-safety; you only say how to release
internal sealed class PrinterHandle() : SafeHandleZeroOrMinusOneIsInvalid(ownsHandle: true)
{
    protected override bool ReleaseHandle() => NativeMethods.printer_close(handle) == 0;
}

internal static partial class NativeMethods
{
    [LibraryImport("libreceipt", StringMarshalling = StringMarshalling.Utf8)]
    internal static partial PrinterHandle printer_open(string device);

    [LibraryImport("libreceipt")]
    internal static partial int printer_close(nint handle);
}
`,
      c`
builder.Services.AddDbContext<ShopDbContext>(o => o.UseSqlServer(connectionString));
// Scoped: one ShopDbContext per HTTP request, disposed by the container when the request ends

public sealed class OrdersController(ShopDbContext db) : ControllerBase
{
    [HttpGet("orders/{id:int}")]
    public async Task<IActionResult> Get(int id, CancellationToken ct)
    {
        var order = await db.Orders.FindAsync([id], ct);
        // db.Dispose();   // wrong: you did not create it, and other services in this request share it
        return order is null ? NotFound() : Ok(order);
    }
}
`
    ]
  },

  'exceptions': {
    details: [
      "Exceptions are .NET's mechanism for reporting that an operation could not do what its name promises. When code throws, the runtime searches up the call stack for a matching `catch`; every `finally` block on the way runs; and if nothing catches it, the process (or, in ASP.NET Core, the request) fails. An exception carries its type, a message, the stack trace captured when it was thrown and optionally an `InnerException` that caused it.",
      "### What to catch, and where",
      "Catch an exception only when you can do something useful: retry, translate it into a meaningful result, add context, or clean up. Catch the most specific type you can handle. Let the rest propagate to a global handler (ASP.NET Core's exception handler middleware, a hosted service's top-level loop) that logs once and returns a safe response. Catching `Exception` and swallowing it hides bugs and is the most common error-handling mistake.",
      "### Rethrowing and wrapping",
      "`throw;` inside a catch rethrows the same exception and preserves its original stack trace. `throw ex;` restarts the trace at the current line, losing where the failure happened. When you translate a low-level failure into a domain-level one, pass the original as the inner exception: `throw new PaymentFailedException(\"...\", ex)`. Exception filters (`when`) let you decide whether to catch before the stack unwinds, which keeps crash dumps and debuggers pointing at the real failure.",
      "### Exceptions versus results",
      "Throwing and catching costs microseconds, which matters only when it happens thousands of times per second, but the bigger issue is design: exceptions are for exceptional situations. Expected outcomes, such as a user typing an invalid coupon code or a product being out of stock, read better as return values: `bool TryX(out T)`, a nullable result, or a Result type. Reserve exceptions for broken assumptions, unavailable infrastructure and programming errors."
    ],
    examples: [
      c`
try
{
    await paymentGateway.ChargeAsync(order.Total, order.CardToken, ct);
}
catch (HttpRequestException ex)
{
    logger.LogWarning(ex, "Charge failed for order {OrderId}", order.Id);
    throw;          // the stack trace still points inside the gateway client
    // throw ex;    // would restart the trace here and hide where the call really failed
}
`,
      c`
public async Task<Product?> FindProductAsync(string sku, CancellationToken ct)
{
    try
    {
        return await http.GetFromJsonAsync<Product>($"catalog/products/{sku}", ct);
    }
    catch (HttpRequestException e) when (e.StatusCode == HttpStatusCode.NotFound)
    {
        return null;    // an unknown SKU is a normal outcome; 500s and timeouts still propagate
    }
}

// Logging without catching: the filter returns false, so the exception keeps flying untouched
try { await importer.RunAsync(ct); }
catch (Exception ex) when (LogAndContinue(ex)) { }

bool LogAndContinue(Exception ex) { logger.LogError(ex, "Import failed"); return false; }
`,
      c`
public sealed class Order
{
    public Order(string customerId, IReadOnlyList<OrderLine> lines, decimal shippingFee)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(customerId);
        ArgumentNullException.ThrowIfNull(lines);
        ArgumentOutOfRangeException.ThrowIfZero(lines.Count);
        ArgumentOutOfRangeException.ThrowIfNegative(shippingFee);

        (CustomerId, Lines, ShippingFee) = (customerId, lines, shippingFee);
    }

    public string CustomerId { get; }
    public IReadOnlyList<OrderLine> Lines { get; }
    public decimal ShippingFee { get; }
}

// new Order("  ", lines, 4.95m)
// ArgumentException: The value cannot be an empty string or composed entirely of whitespace. (Parameter 'customerId')
`,
      c`
private readonly SemaphoreSlim _pdfSlots = new(initialCount: 4);   // at most 4 PDFs rendering at once

public async Task<byte[]> RenderInvoiceAsync(int orderId, CancellationToken ct)
{
    await _pdfSlots.WaitAsync(ct);
    var started = Stopwatch.GetTimestamp();
    try
    {
        return await _renderer.RenderAsync(orderId, ct);
    }
    finally
    {
        _pdfSlots.Release();     // runs on success, on exception and on cancellation
        _metrics.RecordRenderTime(Stopwatch.GetElapsedTime(started));
    }
}
`,
      c`
// An invalid coupon is an expected outcome, so it is a return value, not an exception
public readonly record struct CouponCode(string Value, int PercentOff)
{
    public static bool TryParse(string? input, out CouponCode coupon)
    {
        coupon = default;
        if (input is not { Length: 8 } || !input.StartsWith("SAVE", StringComparison.OrdinalIgnoreCase)) return false;
        if (!int.TryParse(input.AsSpan(4, 2), out var percent) || percent is < 5 or > 50) return false;
        coupon = new CouponCode(input.ToUpperInvariant(), percent);
        return true;
    }
}

app.MapPost("/cart/coupon", (ApplyCouponRequest req) =>
    CouponCode.TryParse(req.Code, out var coupon)
        ? Results.Ok(new { coupon.PercentOff })
        : Results.ValidationProblem(new Dictionary<string, string[]> { ["code"] = ["This coupon code is not valid."] }));
`
    ]
  }
});
