DN.deepDive({
  'ides': {
    details: [
      "The three main environments for .NET are **Visual Studio** (Windows; the most complete, with designers, profilers and deep debugging), **JetBrains Rider** (Windows, macOS, Linux; fast, with strong refactorings and built-in ReSharper inspections) and **VS Code with the C# Dev Kit** (cross-platform and lightweight, good for web and cloud work). All of them use the same SDK, MSBuild and Roslyn analyzers underneath, so a solution behaves the same in each.",
      "### Navigation and refactoring",
      "Most time in a codebase is spent reading and navigating, not typing. Go to definition, find usages, go to implementation, navigate to any symbol or file by name, and view call hierarchies are worth learning as muscle memory. Automated refactorings such as rename, extract method, introduce variable, change signature and move type to file are safe because they use the compiler's semantic model, unlike search-and-replace.",
      "### Debugging and testing in the IDE",
      "The debugger shows the real state of the program: locals, watch expressions, the call stack, threads and tasks, and lets you evaluate expressions or change values while paused. Test explorers run, filter and debug individual tests, and some IDEs show live coverage. Learning these tools usually saves more time than any amount of print-statement debugging.",
      "### Shared settings",
      "Formatting and code-style preferences belong in an `.editorconfig` file committed to the repository, which every IDE and `dotnet format` honour. Personal preferences (theme, keybindings, window layout) stay in user settings. Solution-level files such as `Directory.Build.props`, `global.json` and the tool manifest keep builds identical across editors and CI."
    ],
    examples: [
      { lang: 'text', src: c`
Action               Visual Studio      Rider (IntelliJ keymap)   VS Code + C# Dev Kit
Go to definition     F12                Ctrl+B                    F12
Find usages          Shift+F12          Alt+F7                    Shift+F12
Rename everywhere    Ctrl+R, Ctrl+R     Shift+F6                  F2
Extract method       Ctrl+R, Ctrl+M     Ctrl+Alt+M                Ctrl+.  then "Extract method"
Quick actions/fixes  Ctrl+.             Alt+Enter                 Ctrl+.
Search everything    Ctrl+T             Shift, Shift              Ctrl+T (symbols), Ctrl+P (files)

Windows/Linux keys shown; on macOS most use Cmd instead of Ctrl.
` },
      c`
public decimal DiscountFor(Cart cart)
{
    var tier = _loyalty.TierFor(cart.CustomerId);   // set a breakpoint here (F9), then:
    // - hover 'cart', or add  cart.Lines.Sum(l => l.Quantity)  to the Watch window
    // - Immediate window: evaluate  _loyalty.TierFor("cus_381")  without changing code
    // - change 'tier' in Locals and use "Set Next Statement" to replay the switch below
    return tier switch
    {
        Tier.Gold => 0.15m,
        Tier.Silver => 0.05m,
        _ => 0m
    };
}
// Test Explorer: right-click the failing test -> Debug. You stop here with that test's data.
`,
      { name: '.editorconfig', lang: 'text', src: c`
# At the repository root: read by Visual Studio, Rider, VS Code and dotnet format
root = true

[*]
indent_style = space
insert_final_newline = true
charset = utf-8

[*.cs]
indent_size = 4
csharp_style_namespace_declarations = file_scoped:warning
csharp_style_var_when_type_is_apparent = true:suggestion
dotnet_style_qualification_for_field = false:suggestion
dotnet_diagnostic.CA2007.severity = none      # ConfigureAwait: not needed in ASP.NET Core apps

[*.{json,yml,yaml,csproj,props}]
indent_size = 2
` }
    ]
  },

  'analyzers-editorconfig': {
    details: [
      "Roslyn analyzers inspect your code during compilation and report diagnostics: possible bugs, performance problems, security issues and style violations. They run in the IDE as you type and in every command-line build, so the same rules apply on every machine and in CI. The SDK ships the .NET code-quality analyzers (CA rules) and code-style analyzers (IDE rules); NuGet packages add many more.",
      "### Turning rules up",
      "By default only a modest set of CA rules is enabled as warnings. `AnalysisLevel` (or `AnalysisMode`) raises that: `latest-recommended` enables a broader recommended set, `latest-all` enables nearly everything. Individual rules are tuned in `.editorconfig` with `dotnet_diagnostic.<ID>.severity = error | warning | suggestion | none`, which lets you match rules to the project, for example disabling `ConfigureAwait` warnings in an ASP.NET Core app but keeping them in a library.",
      "### Making the build enforce it",
      "`TreatWarningsAsErrors` turns every warning into a build failure, which keeps warnings from accumulating into noise nobody reads; it is far easier to adopt on day one than on a codebase with thousands of warnings. Code-style (IDE) rules only run in the IDE unless `EnforceCodeStyleInBuild` is set, and `dotnet format --verify-no-changes` in CI fails the build when code is not formatted according to `.editorconfig`.",
      "### Third-party analyzers",
      "Popular additions include **Meziantou.Analyzer** (many correctness and performance rules), **Roslynator** (hundreds of refactorings and analyzers), **SonarAnalyzer.CSharp** (bugs, code smells, security hotspots) and **StyleCop.Analyzers** (style and documentation conventions). Add them centrally in `Directory.Build.props` with `PrivateAssets=\"all\"` so they do not flow to consumers of your packages, and introduce them gradually, enabling rules your team agrees on."
    ],
    examples: [
      c`
// <AnalysisLevel>latest-recommended</AnalysisLevel> (or latest-all) reports issues such as:
public async Task<string> ExportLineAsync(Order order, CancellationToken ct)
{
    string total = order.Total.ToString();
    // CA1305: The behavior of 'decimal.ToString()' could vary based on the current user's locale settings.

    string rates = await _http.GetStringAsync($"rates/{order.Currency}");
    // CA2016: Forward the 'ct' parameter to the 'GetStringAsync' method ...

    return $"{order.Id};{total};{rates}";
}
`,
      { name: 'Directory.Build.props', lang: 'xml', src: c`
<Project>
  <PropertyGroup>
    <!-- From day one, so warnings never pile up into noise -->
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
    <!-- Low and moderate NuGet advisories stay warnings; high and critical fail the build -->
    <WarningsNotAsErrors>NU1901;NU1902</WarningsNotAsErrors>
  </PropertyGroup>
</Project>
<!-- Turning this on in a five-year-old codebase means fixing thousands of warnings first. -->
` },
      { lang: 'text', src: c`
# Shop.Api.csproj
<EnforceCodeStyleInBuild>true</EnforceCodeStyleInBuild>

# .editorconfig
csharp_style_namespace_declarations = file_scoped:warning
dotnet_diagnostic.IDE0161.severity = warning

# Now the command-line build (and CI) reports style rules, not just the IDE:
$ dotnet build
src/Shop.Api/Orders/OrderService.cs(3,1): error IDE0161: Convert to file-scoped namespace
` },
      { name: 'Directory.Build.props', lang: 'xml', src: c`
<Project>
  <ItemGroup>
    <!-- PrivateAssets="all": analyzers are not passed on to consumers of your packages -->
    <PackageReference Include="Meziantou.Analyzer" PrivateAssets="all" />
    <PackageReference Include="Roslynator.Analyzers" PrivateAssets="all" />
    <PackageReference Include="SonarAnalyzer.CSharp" PrivateAssets="all" />
  </ItemGroup>
</Project>
<!-- Typical findings:
     MA0006   Use string.Equals instead of the equality operator
     RCS1077  Optimize LINQ method call
     S2583    Change this condition so that it does not always evaluate to 'true' -->
` },
      { lang: 'sh', src: c`
# CI: fail if any file is not formatted according to .editorconfig
dotnet format --verify-no-changes --severity warn
#   src/Shop.Api/Program.cs(12,1): error WHITESPACE: Fix whitespace formatting.

# Locally: fix everything, or one category at a time
dotnet format
dotnet format whitespace
dotnet format style --severity info
` }
    ]
  },

  'debugging': {
    details: [
      "A debugger lets you pause a running program and inspect its real state instead of guessing from logs. The .NET debuggers in Visual Studio, Rider and VS Code support breakpoints, stepping, watch expressions, the call stack, threads and async tasks, and editing code while paused (Edit and Continue / Hot Reload).",
      "### Smarter breakpoints",
      "A plain breakpoint in a loop over 40,000 orders is useless. **Conditional breakpoints** stop only when an expression is true (`order.Id == 1042`, `total < 0`), **hit counts** stop on the Nth pass, and **dependent breakpoints** activate only after another breakpoint was hit. **Tracepoints** (logpoints) print a message with interpolated values and continue, which is like adding a log line without editing or restarting.",
      "### Exceptions and framework code",
      "By default the debugger stops only on unhandled exceptions, so failures that some layer catches and logs pass silently. Enabling first-chance breaks for specific exception types stops at the exact `throw` site with all local state intact. With **Just My Code** disabled and **Source Link** enabled, you can step into ASP.NET Core, EF Core or any package that publishes Source Link, with the debugger downloading the exact source for the version you use.",
      "### Making types debuggable and debugging elsewhere",
      "`[DebuggerDisplay]` and `[DebuggerTypeProxy]` control how your types appear in watch windows, so an order shows as `1042 Paid total=38.97` instead of `{Shop.Domain.Order}`. When the problem only appears in a specific environment, attach to a running process, a Docker container, WSL or a remote machine. When attaching is impossible, collect a dump and analyse it later."
    ],
    examples: [
      c`
foreach (var order in todaysOrders)                 // 40,000 orders
{
    decimal total = pricing.Calculate(order);
    // Breakpoint on the line below, with one of:
    //   Condition:  order.Id == 1042
    //   Condition:  total < 0               (catch the bad case whenever it happens)
    //   Hit count:  break when hit count is >= 5000
    invoices.Add(Invoice.For(order, total));
}
`,
      c`
public async Task<PaymentResult> ChargeAsync(Order order, CancellationToken ct)
{
    var result = await _gateway.ChargeAsync(order.Total, order.CardToken, ct);

    // Tracepoint on the next line (breakpoint > Actions > log a message, and continue):
    //   Charged order {order.Id}: {result.Status} after {result.Attempts} attempts
    // It prints to the Output/Debug console without stopping, editing or recompiling.
    return result;
}
`,
      c`
try
{
    await importer.ImportAsync(supplierFile, ct);
}
catch (Exception ex)
{
    logger.LogWarning(ex, "Import of {File} failed", supplierFile);   // swallowed: no break here
}

// Exception Settings: enable "break when thrown" for System.FormatException
// (or all Common Language Runtime Exceptions). The debugger now stops at the throw
// inside ImportAsync, on the exact line, with the offending CSV row in Locals.
`,
      c`
var order = new Order { Id = 1042, Status = OrderStatus.Paid, Total = 38.97m };
if (order.Total < 0 && Debugger.IsAttached)
    Debugger.Break();                        // stop here, but only when a debugger is attached

[DebuggerDisplay("{Id} {Status,nq} total={Total} lines={Lines.Count}")]
public sealed class Order
{
    public int Id { get; init; }
    public OrderStatus Status { get; set; }
    public decimal Total { get; set; }
    public List<OrderLine> Lines { get; } = [];
}
// Watch window: 1042 Paid total=38.97 lines=0   instead of   {Shop.Domain.Order}
`,
      { lang: 'text', src: c`
Visual Studio: Tools > Options > Debugging > General
  [ ] Enable Just My Code
  [x] Enable Source Link support
Debugging > Symbols
  [x] Microsoft Symbol Servers
  [x] NuGet.org Symbol Server

Now F11 on  await db.SaveChangesAsync()  steps into EF Core's own source,
downloaded for exactly the version the project references.

Rider: Settings > Build, Execution, Deployment > Debugger > enable external source debugging
VS Code: "justMyCode": false and "symbolOptions" in launch.json
` },
      { lang: 'sh', src: c`
# Visual Studio / Rider: Attach to Process (Ctrl+Alt+P), filter by "Shop.Api"
#   Connection type "Docker (Linux Container)" lists processes inside running containers
#   Connection type "SSH" attaches to a remote Linux machine

# No IDE can reach the machine? Capture the state instead and analyse it later:
dotnet-dump collect -p $(pgrep -f Shop.Api.dll) -o /tmp/shop-api.dmp
` }
    ]
  },

  'diagnostics-tools': {
    details: [
      "When a production service is slow, leaking memory or hanging, you need data from the running process, not a reproduction on your laptop. The .NET diagnostic tools (`dotnet-counters`, `dotnet-trace`, `dotnet-dump`, `dotnet-gcdump`, `dotnet-stack`) connect to a process through the runtime's diagnostics port, work on Windows, Linux and macOS, and need no restart or code changes.",
      "### Start with counters",
      "`dotnet-counters` shows live metrics: CPU, GC heap size and collection counts, allocation rate, thread-pool thread count and queue length, lock contention, exception rate, and ASP.NET Core request rate and failures. It is the quickest way to classify a problem: high CPU, memory growth, GC pressure, starvation or errors. The same metrics are available to OpenTelemetry for continuous monitoring.",
      "### Traces, dumps and heap snapshots",
      "`dotnet-trace` records an EventPipe trace: CPU sampling shows where time goes, and GC and allocation events show who allocates. Open traces in PerfView, Visual Studio or speedscope. `dotnet-dump` captures the full process memory, which you analyse with SOS commands: `dumpheap -stat` for memory by type, `gcroot` to see why an object is alive, `clrstack -all` for every thread's stack, and `syncblk` for lock owners in deadlocks. `dotnet-gcdump` captures only the managed heap graph, smaller and safer to collect, and comparing two snapshots reveals what grows.",
      "### Recognising common patterns",
      "Low CPU, a growing thread count and a long thread-pool queue mean threads are blocked, usually sync-over-async; dumps show many threads waiting in `Task.Wait` or `Monitor.Wait`. Steady memory growth with objects rooted by a static dictionary or event handler means a leak. High CPU with heavy gen 0 collections means allocation pressure. Dumps contain everything in memory, including secrets and personal data, so handle them like production data."
    ],
    examples: [
      { lang: 'sh', src: c`
dotnet tool install -g dotnet-counters
dotnet-counters monitor -n Shop.Api --counters System.Runtime,Microsoft.AspNetCore.Hosting

# Typical view (counter names vary slightly between runtime versions):
#   CPU Usage (%)                                 12
#   GC Heap Size (MB)                            184
#   Allocation Rate (B / 1 sec)           48,211,456
#   ThreadPool Queue Length                        0
#   Exception Count (Count / 1 sec)                3
#   Requests Per Second                          950
` },
      { lang: 'sh', src: c`
dotnet tool install -g dotnet-trace

# 30 seconds of CPU sampling while the slow endpoint is being called
dotnet-trace collect -n Shop.Api --profile cpu-sampling --duration 00:00:30
# -> Shop.Api_20261208_101500.nettrace

dotnet-trace convert Shop.Api_20261208_101500.nettrace --format Speedscope
# Open the .speedscope.json at speedscope.app, or the .nettrace in PerfView or Visual Studio
` },
      { lang: 'sh', src: c`
dotnet-dump collect -n Shop.Api -o shop-api.dmp
dotnet-dump analyze shop-api.dmp

> dumpheap -stat                     # memory by type, largest last
>   ...   412,880   39,636,480  Shop.Domain.CartLine
> dumpheap -type Shop.Domain.CartLine -short
> gcroot 00007f3a1c2b4f80            # why is this instance alive? (e.g. a static cache)
> clrstack -all                      # every managed thread's call stack
> syncblk                            # which thread holds which lock (deadlocks)
` },
      { lang: 'sh', src: c`
dotnet tool install -g dotnet-gcdump

dotnet-gcdump collect -n Shop.Api -o before.gcdump
# ...run the suspected leaking scenario for ten minutes...
dotnet-gcdump collect -n Shop.Api -o after.gcdump

dotnet-gcdump report after.gcdump | head -15
# Open both files in Visual Studio or PerfView and compare: the type whose count
# keeps growing between snapshots is the leak.
` },
      { lang: 'text', src: c`
dotnet-counters during the incident:

  CPU Usage (%)                       9      <- low: threads are not busy...
  ThreadPool Thread Count           187      <- ...yet the pool keeps adding threads
  ThreadPool Queue Length         2,340      <- and work is waiting for one
  Requests Per Second                40      <- normally about 900

Diagnosis: threads are blocked, not working. Typical cause: .Result, .Wait() or blocking I/O.
Confirm: dotnet-dump analyze -> clrstack -all shows many threads in Task.Wait / Monitor.Wait.
` }
    ]
  },

  'global-local-tools': {
    details: [
      ".NET tools are console applications distributed as NuGet packages and installed with the `dotnet tool` command. Many everyday utilities are tools: `dotnet-ef`, `dotnet-counters`, `dotnet-trace`, `dotnet-dump`, `dotnet-format` (before it joined the SDK), ReportGenerator, Stryker, `dotnet-outdated` and many more.",
      "### Global tools",
      "A global tool (`dotnet tool install -g`) is installed once per user into `~/.dotnet/tools` and is available from any directory. That is convenient for diagnostic tools you use everywhere, but different projects cannot pin different versions, and CI agents need their own installation step.",
      "### Local tools",
      "A local tool is recorded in a manifest file, `.config/dotnet-tools.json`, committed to the repository. `dotnet tool restore` installs exactly the listed versions, so every developer and CI agent runs the same `dotnet-ef` or Stryker version as the code expects. Local tools run with `dotnet <command>` or `dotnet tool run <command>` from within the repository.",
      "### Running and building tools",
      ".NET 10 adds `dnx` (and the equivalent `dotnet tool exec`), which downloads and runs a tool once without installing it, handy for one-off utilities and scripts. Writing your own tool is just a console app with `<PackAsTool>true</PackAsTool>` and a command name; `dotnet pack` produces a package your team can install from a feed. Since .NET 10, tools can also be packed per platform, including Native AOT builds."
    ],
    examples: [
      { lang: 'sh', src: c`
dotnet tool install -g dotnet-ef
dotnet tool install -g dotnet-counters
dotnet tool list -g                 # what is installed for this user, and which versions
dotnet tool update -g dotnet-ef

dotnet ef --version                 # available from any directory
` },
      { lang: 'sh', src: c`
dotnet new tool-manifest                       # creates .config/dotnet-tools.json
dotnet tool install dotnet-ef --version 10.0.0
dotnet tool install dotnet-reportgenerator-globaltool
git add .config/dotnet-tools.json

# A teammate or CI agent after cloning:
dotnet tool restore
dotnet ef migrations list                      # runs the version pinned in the manifest
` },
      { lang: 'sh', src: c`
# .NET 10: run a tool once without installing it (cached for next time)
dnx dotnet-serve -p 8080 -d ./wwwroot          # serve a static folder for a quick test
dnx dotnet-counters ps                          # list .NET processes on this machine

# The long form does the same:
dotnet tool exec dotnet-counters ps
` },
      { name: 'Shop.Cli.csproj', lang: 'xml', src: c`
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net10.0</TargetFramework>
    <PackAsTool>true</PackAsTool>
    <ToolCommandName>shop</ToolCommandName>
    <PackageId>Contoso.Shop.Cli</PackageId>
    <Version>1.2.0</Version>
  </PropertyGroup>
</Project>

<!-- dotnet pack -o ./nupkg
     dotnet tool install -g Contoso.Shop.Cli --add-source ./nupkg
     shop reindex --tenant acme -->
` }
    ]
  },

  'hot-reload': {
    details: [
      "`dotnet watch` monitors your project files and reacts to changes: it applies supported edits to the running application with **Hot Reload**, rebuilds and restarts when an edit cannot be applied, and can rerun tests. The result is a tight feedback loop where most changes are visible within a second of saving, without losing application state such as a logged-in session or a populated form.",
      "### What can be hot reloaded",
      "Hot Reload uses the runtime's metadata update capability (the same mechanism as Edit and Continue) to patch code in the running process. Method body changes, new methods, new types, lambda changes, Razor and Blazor markup, CSS and many other edits apply in place. Changes that the runtime cannot apply, known as **rude edits**, such as changing a method signature in some ways, adding fields to structs, or changing generic type parameters, require a restart.",
      "### Working with dotnet watch",
      "`dotnet watch` (for `run`) and `dotnet watch test` cover most development loops. When a rude edit happens it asks whether to restart; setting `DOTNET_WATCH_RESTART_ON_RUDE_EDIT=true` makes that automatic. Visual Studio and Rider offer Hot Reload with the debugger attached as well. Note that hot-reloaded changes do not re-run code that already executed, such as startup configuration and DI registrations, so restart when you change those.",
      "### When to turn it off",
      "`--no-hot-reload` makes `dotnet watch` restart the process on every change, which is useful when you are working on startup logic, static initialisers, configuration binding or middleware order, where in-place patching would leave the old behaviour running."
    ],
    examples: [
      { lang: 'sh', src: c`
dotnet watch --project src/Shop.Api                  # API: edit an endpoint, save, it applies
dotnet watch --project src/Shop.Web                  # Blazor: markup and C# update in the browser
dotnet watch test --project tests/Shop.Domain.Tests  # reruns the tests on every save
` },
      { lang: 'sh', src: c`
$ dotnet watch --project src/Shop.Api
dotnet watch: Hot reload enabled.
dotnet watch: Hot reload of changes succeeded.               # edited a method body
dotnet watch: Unable to apply hot reload because of a rude edit.   # changed a struct's fields
dotnet watch: Do you want to restart your app? Yes (y) / No (n) / Always (a) / Never (v)

# Restart automatically on rude edits instead of asking
export DOTNET_WATCH_RESTART_ON_RUDE_EDIT=true
` },
      c`
// While dotnet watch runs, edits like these apply in place, keeping app state:
app.MapGet("/api/products/{id:int}", async (int id, ShopDb db) =>
{
    var p = await db.Products.FindAsync(id);
    return p is null
        ? Results.NotFound()
        : Results.Ok(new { p.Id, p.Name, p.Price, p.Currency });   // add a field, save: done
});
// Also instant: .razor markup, .cshtml views, CSS and scoped CSS, new methods and types.
// Not re-run: code that already executed, such as DI registrations in Program.cs.
`,
      { lang: 'sh', src: c`
# Restart the process on every change instead of patching it (clean state each time)
dotnet watch --no-hot-reload --project src/Shop.Api
# Use it while changing startup code: DI registrations, middleware order, options binding.
` }
    ]
  },

  'github-actions': {
    details: [
      "GitHub Actions runs workflows defined in YAML files under `.github/workflows` in response to events: pushes, pull requests, tags, schedules or manual triggers. A typical .NET CI workflow checks out the code, installs the SDK, restores packages, builds, runs tests with coverage, checks for vulnerable dependencies and publishes artifacts. Deployment workflows add environments, approvals and cloud credentials.",
      "### A reliable build",
      "`actions/setup-dotnet` installs the SDK; pointing it at your `global.json` keeps CI on exactly the SDK version developers use. Restore once, then build with `--no-restore` and test with `--no-build` so each step reuses the previous one's output and the logs show clearly which phase failed. Build in Release with warnings as errors so CI enforces the same quality bar as local builds.",
      "### Speed and feedback",
      "Caching the NuGet package folder, keyed on lock files or project files, avoids downloading every dependency on every run. Test results (TRX), coverage reports and published binaries should be uploaded as artifacts, with `if: always()` so they survive failures. A matrix can test several operating systems or target frameworks in parallel.",
      "### Security",
      "Grant workflows the minimum `permissions` they need, pin third-party actions to versions you trust, and fail builds on known vulnerable packages. For deployments, prefer **OIDC federation**: the workflow requests a short-lived token from GitHub that your cloud provider (Azure, AWS, Google Cloud) trusts for a specific repository, branch or environment, so no long-lived secret is stored in the repository at all."
    ],
    examples: [
      { lang: 'yaml', src: c`
- uses: actions/checkout@v4
- uses: actions/setup-dotnet@v4
  with:
    global-json-file: global.json     # installs exactly the SDK pinned in the repository
- run: dotnet --version               # 10.0.100
` },
      { lang: 'yaml', src: c`
- uses: actions/setup-dotnet@v4
  with:
    global-json-file: global.json
    cache: true                                    # caches ~/.nuget/packages between runs
    cache-dependency-path: "**/packages.lock.json" # the cache key changes when dependencies change
- run: dotnet restore --locked-mode                # fail if a lock file is out of date
` },
      { lang: 'yaml', src: c`
- run: dotnet restore
- run: dotnet build -c Release --no-restore -warnaserror
- run: >
    dotnet test -c Release --no-build
    --logger trx --results-directory TestResults
    --collect:"XPlat Code Coverage"
` },
      { lang: 'yaml', src: c`
- name: Fail on vulnerable packages
  run: |
    dotnet list package --vulnerable --include-transitive 2>&1 | tee vulnerable.txt
    ! grep -q "has the following vulnerable packages" vulnerable.txt

- uses: actions/upload-artifact@v4
  if: always()                        # keep test results and coverage even when tests fail
  with:
    name: test-results
    path: TestResults/
` },
      { name: '.github/workflows/deploy.yml', lang: 'yaml', src: c`
permissions:
  id-token: write        # allows the job to request an OIDC token from GitHub
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    environment: production          # approvals and environment-scoped variables
    steps:
      - uses: azure/login@v2
        with:                         # no client secret stored anywhere
          client-id: ${'$'}{{ vars.AZURE_CLIENT_ID }}
          tenant-id: ${'$'}{{ vars.AZURE_TENANT_ID }}
          subscription-id: ${'$'}{{ vars.AZURE_SUBSCRIPTION_ID }}
      - run: >
          az containerapp update -n shop-api -g shop-prod
          --image ghcr.io/contoso/shop-api:${'$'}{{ github.sha }}
` }
    ]
  },

  'docker': {
    details: [
      "Containers package an application with its runtime dependencies into an image that runs the same way on a laptop, in CI and in production. .NET is container-friendly: Microsoft publishes official images, the runtime respects container CPU and memory limits, and the SDK can even build images without a Dockerfile (`dotnet publish /t:PublishContainer`).",
      "### Choosing images",
      "Use `mcr.microsoft.com/dotnet/sdk` only to build. Run ASP.NET Core apps on `aspnet`, console and worker apps on `runtime`, and self-contained or Native AOT apps on `runtime-deps`, which contains only the operating-system libraries .NET needs. Variants include Debian, Ubuntu, Alpine and Azure Linux, plus **chiseled** Ubuntu images that strip out the shell, package manager and everything else not needed at run time, making images much smaller and reducing what vulnerability scanners flag.",
      "### Secure defaults",
      "Since .NET 8, the images listen on port 8080 instead of 80 and include a non-root user exposed as `APP_UID`, so `USER $APP_UID` runs the app without root privileges; chiseled images are non-root by default. Multi-stage builds keep compilers and source code out of the final image.",
      "### Fast builds and right-sized containers",
      "Docker caches each layer and reuses it until its inputs change. Copying only the project files (and central package files) first, then restoring, then copying the rest of the source means a code change does not trigger a full package restore. At run time, set memory and CPU limits: the GC sizes its heap from the container's memory limit (75% by default) and `Environment.ProcessorCount` reflects the CPU limit, so the runtime adapts automatically."
    ],
    examples: [
      { lang: 'docker', src: c`
# Build: the SDK image has compilers and NuGet
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build

# Run, choosing the smallest image that fits the app:
# ASP.NET Core app (framework-dependent)
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS web
# Console or worker service
FROM mcr.microsoft.com/dotnet/runtime:10.0 AS worker
# Self-contained or Native AOT: only the OS libraries .NET needs
FROM mcr.microsoft.com/dotnet/runtime-deps:10.0 AS native
` },
      { lang: 'docker', src: c`
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY . .
RUN dotnet publish src/Shop.Api/Shop.Api.csproj -c Release -o /app

# Chiseled: no shell, no package manager, non-root by default
FROM mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled
WORKDIR /app
COPY --from=build /app .
ENTRYPOINT ["dotnet", "Shop.Api.dll"]

# Roughly a third of the size of the full image, with far fewer packages to patch.
# There is no 'docker exec ... sh': debug with 'docker debug' or a sidecar container.
` },
      { lang: 'docker', src: c`
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .

# .NET 8+ images listen on 8080 (ASPNETCORE_HTTP_PORTS=8080) and include a non-root user
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Shop.Api.dll"]

# docker run -p 8080:8080 contoso/shop-api:1.4.0
` },
      { lang: 'docker', src: c`
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# 1. Only the files that affect restore: this layer is reused until a dependency changes
COPY Directory.Build.props Directory.Packages.props global.json ./
COPY src/Shop.Api/Shop.Api.csproj src/Shop.Api/
COPY src/Shop.Domain/Shop.Domain.csproj src/Shop.Domain/
RUN dotnet restore src/Shop.Api/Shop.Api.csproj

# 2. Then the source: editing a .cs file only reruns the steps from here on
COPY . .
RUN dotnet publish src/Shop.Api/Shop.Api.csproj -c Release --no-restore -o /app
` },
      { lang: 'sh', src: c`
docker run -d --name shop-api --memory 512m --cpus 1 -p 8080:8080 contoso/shop-api:1.4.0

# Inside the container the runtime adapts automatically:
#   GC heap hard limit:          75% of 512 MB (about 384 MB)
#   Environment.ProcessorCount:  1, so Server GC uses a single heap
# Without limits, the GC sizes itself for the whole host machine and can be OOM-killed.
` }
    ]
  },

  'aspire': {
    details: [
      "Aspire is an opinionated stack for building, running and deploying distributed applications in .NET. It does not replace ASP.NET Core or your infrastructure; it removes the friction of running several services, databases, caches and brokers together during development, and gives every service consistent observability, health checks and resilience.",
      "### The AppHost",
      "The **AppHost** project is C# code that describes your application model: projects, containers (PostgreSQL, Redis, RabbitMQ, Kafka), cloud resources and how they reference each other. Running the AppHost starts everything in the right order, injects connection strings and service URLs as configuration, and opens the dashboard. Declaring `api.WithReference(db)` is all it takes for the API to receive the database connection string.",
      "### Service defaults and integrations",
      "The **ServiceDefaults** project, shared by every service, configures OpenTelemetry (logs, traces, metrics), default health check endpoints, service discovery and the standard HTTP resilience handler in one call: `builder.AddServiceDefaults()`. **Integrations** are NuGet packages such as `Aspire.Npgsql.EntityFrameworkCore.PostgreSQL` or `Aspire.StackExchange.Redis` that register clients by resource name, with health checks, telemetry and retries already configured.",
      "### Dashboard and deployment",
      "The **dashboard** shows every resource with its state, endpoints and environment, plus console logs, structured logs, distributed traces and metrics across all services; it is also available as a standalone container for any OpenTelemetry app. The same application model drives deployment: publishers generate Docker Compose files, Kubernetes manifests or Azure Container Apps infrastructure, and the `aspire` CLI (or the Azure Developer CLI) publishes and deploys them."
    ],
    examples: [
      c`
// Shop.AppHost/AppHost.cs
var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddPostgres("postgres").WithDataVolume().WithPgAdmin();
var shopDb = postgres.AddDatabase("shopdb");
var cache = builder.AddRedis("cache");
var messaging = builder.AddRabbitMQ("messaging");

var api = builder.AddProject<Projects.Shop_Api>("api")
    .WithReference(shopDb).WaitFor(shopDb)     // injects ConnectionStrings__shopdb
    .WithReference(cache)
    .WithReference(messaging);

builder.AddProject<Projects.Shop_Worker>("worker")
    .WithReference(shopDb)
    .WithReference(messaging);

builder.Build().Run();
`,
      c`
// Shop.ServiceDefaults/Extensions.cs (excerpt of the template's code)
public static class Extensions
{
    public static TBuilder AddServiceDefaults<TBuilder>(this TBuilder builder)
        where TBuilder : IHostApplicationBuilder
    {
        builder.ConfigureOpenTelemetry();                 // logs, traces and metrics over OTLP
        builder.AddDefaultHealthChecks();                 // /health and /alive
        builder.Services.AddServiceDiscovery();           // "https+http://catalog" -> real URL
        builder.Services.ConfigureHttpClientDefaults(http =>
        {
            http.AddStandardResilienceHandler();          // retries, timeouts, circuit breaker
            http.AddServiceDiscovery();
        });
        return builder;
    }
}

// In every service's Program.cs:
//   builder.AddServiceDefaults();
//   ...
//   app.MapDefaultEndpoints();
`,
      c`
// Shop.Api/Program.cs: names match the resources declared in the AppHost
var builder = WebApplication.CreateBuilder(args);
builder.AddServiceDefaults();

builder.AddNpgsqlDbContext<ShopDb>("shopdb");     // DbContext + health check + tracing + retries
builder.AddRedisClient("cache");                  // IConnectionMultiplexer + health check + tracing
builder.AddRabbitMQClient("messaging");           // IConnection + health check + tracing

// Calls between projects use service discovery instead of hard-coded URLs
builder.Services.AddHttpClient<CatalogClient>(c => c.BaseAddress = new Uri("https+http://catalog"));
`,
      { lang: 'text', src: c`
$ aspire run                    (or: dotnet run --project src/Shop.AppHost)
  Dashboard: https://localhost:17043/login?t=3f1c...

Dashboard pages
  Resources        each project and container: state, endpoints, environment variables
  Console logs     raw output per resource
  Structured logs  filter by resource, level or any property (OrderId = 1042)
  Traces           one checkout: api -> postgres -> rabbitmq -> worker -> smtp
  Metrics          request durations, GC, thread pool, your own meters
` },
      c`
// AppHost: declare deployment targets alongside the resources
builder.AddDockerComposeEnvironment("compose");           // package Aspire.Hosting.Docker
// builder.AddKubernetesEnvironment("k8s");               // package Aspire.Hosting.Kubernetes
// builder.AddAzureContainerAppEnvironment("aca");        // package Aspire.Hosting.Azure.AppContainers

// Then, from the AppHost folder:
//   aspire publish -o ./deploy     -> docker-compose.yaml + .env (or Helm/Bicep for other targets)
//   aspire deploy                  -> provisions and deploys to the configured target
// The Azure Developer CLI also understands the model: azd init && azd up
`
    ]
  },

  'opentelemetry': {
    details: [
      "OpenTelemetry (OTel) is the vendor-neutral standard for telemetry: **traces**, **metrics** and **logs**, with a common data model, context propagation across services and a wire protocol (OTLP). You instrument once and send data to any compatible backend: Jaeger, Grafana Tempo and Prometheus, Azure Monitor, Datadog, Honeycomb, Elastic, New Relic or the Aspire dashboard.",
      "### Traces and spans",
      "A trace follows one operation, such as a checkout request, across every service it touches. Each unit of work is a **span** with a name, timing, attributes and status, nested under its parent. In .NET a span is a `System.Diagnostics.Activity` created from an `ActivitySource`. The W3C `traceparent` header carries the trace context between services, so a request entering the API, calling the payment provider and publishing a message to a worker appears as one connected trace.",
      "### Metrics",
      "Metrics are numeric measurements aggregated over time: request rate and duration histograms, queue lengths, GC statistics, orders placed per minute. They are cheap to store and query for long periods, which makes them the basis for dashboards, SLOs and alerts. .NET exposes them through `System.Diagnostics.Metrics` (`Meter`, `Counter<T>`, `Histogram<T>`, gauges), created via `IMeterFactory` in DI-based apps; ASP.NET Core, HttpClient, the runtime and Kestrel publish built-in metrics with standard semantic names.",
      "### Setting it up",
      "The `OpenTelemetry.Extensions.Hosting` package wires tracing, metrics and logging into the host. Instrumentation packages add spans and metrics for ASP.NET Core, HttpClient, gRPC, SQL clients, EF Core, Redis and more. Exporters send data out, most commonly via OTLP to an OpenTelemetry Collector that batches, filters and forwards to one or more backends. Standard environment variables (`OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`) configure the destination without code changes."
    ],
    examples: [
      { lang: 'text', src: c`
Trace 4bf92f3577b34da6a3ce929d0e0e4736   POST /api/checkout   1.42 s

shop-api       POST /api/checkout                          1.42 s
  postgres     SELECT ... FROM carts WHERE id = @id          12 ms
  http         POST https://payments.example/charges        1.10 s   <- the slow part
  rabbitmq     publish order.placed                           4 ms
shop-worker    process order.placed                         230 ms
  smtp         send order confirmation                      180 ms
` },
      c`
builder.Services.AddOpenTelemetry()
    .WithMetrics(m => m
        .AddAspNetCoreInstrumentation()      // http.server.request.duration
        .AddHttpClientInstrumentation()      // http.client.request.duration
        .AddRuntimeInstrumentation()         // GC, thread pool, exceptions
        .AddMeter("Shop.Checkout")           // your business metrics
        .AddOtlpExporter());

// Pre-aggregated numbers are cheap to keep for months: dashboards and alerts such as
// "p95 checkout latency above 800 ms for 5 minutes"
`,
      c`
builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService("shop-api", serviceVersion: "1.4.0"))
    .WithTracing(t => t
        .AddAspNetCoreInstrumentation()               // incoming requests
        .AddHttpClientInstrumentation()               // outgoing calls (adds traceparent)
        .AddEntityFrameworkCoreInstrumentation()      // SQL commands
        .AddRedisInstrumentation()                    // StackExchange.Redis commands
        .AddSource("Shop.*")                          // your own ActivitySources
        .AddOtlpExporter());
`,
      c`
public sealed class CheckoutService(IPaymentGateway payments, IMeterFactory meterFactory)
{
    private static readonly ActivitySource Source = new("Shop.Checkout");
    private readonly Counter<long> _ordersPlaced =
        meterFactory.Create("Shop.Checkout").CreateCounter<long>("shop.orders.placed", unit: "{order}");

    public async Task<Order> CheckoutAsync(Cart cart, CancellationToken ct)
    {
        using var activity = Source.StartActivity("checkout");   // null when nobody listens: cheap
        activity?.SetTag("shop.cart.lines", cart.Lines.Count);

        var order = Order.From(cart);
        var result = await payments.ChargeAsync(order.Total, cart.CardToken, ct);
        if (!result.Succeeded)
            activity?.SetStatus(ActivityStatusCode.Error, result.DeclineReason);
        else
            _ordersPlaced.Add(1, new KeyValuePair<string, object?>("country", order.ShippingCountry));

        return order;
    }
}
`,
      { lang: 'sh', src: c`
# One application configuration, any backend: standard OpenTelemetry environment variables
export OTEL_SERVICE_NAME=shop-api
export OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4317
export OTEL_RESOURCE_ATTRIBUTES=deployment.environment=production

# Local development: the standalone Aspire dashboard is a complete OTLP backend
docker run --rm -p 18888:18888 -p 4317:18889 mcr.microsoft.com/dotnet/aspire-dashboard:latest
# UI at http://localhost:18888, the app sends OTLP to localhost:4317
` }
    ]
  },

  'versioning-releasing': {
    details: [
      "Publishing a library, whether to nuget.org or an internal feed, is a promise to its consumers: a clear version number, a stable public API within a major version, and enough metadata to understand, debug and trust the package. Good release hygiene prevents broken builds downstream and makes upgrades routine.",
      "### Semantic versioning",
      "SemVer encodes compatibility in the version number. Increment PATCH for backward-compatible bug fixes, MINOR for backward-compatible new features, MAJOR for breaking changes. A prerelease suffix (`3.0.0-preview.2`, `2.5.1-rc.1`) marks versions that NuGet hides unless consumers opt in. In .NET, breaking changes include removing or renaming public members, changing signatures and changing behaviour callers rely on.",
      "### Versions from source control",
      "Editing version numbers by hand is error-prone. Tools such as **MinVer** and **Nerdbank.GitVersioning** compute the version from git tags and history during the build, so tagging `v2.5.0` produces a 2.5.0 package and untagged commits produce clearly marked prereleases. CI then publishes whatever the build calculated.",
      "### Debuggable, trustworthy packages",
      "**Source Link** (built into the .NET 8+ SDK for GitHub and Azure Repos) embeds repository and commit information so consumers can step into your exact source. Publish symbols as a `.snupkg`, include a README, a licence expression, the repository URL and tags. To catch accidental breaking changes, enable **package validation**, which compares a new package with a previous release, or the **PublicApiAnalyzers**, which track the public surface in text files reviewed in pull requests."
    ],
    examples: [
      { lang: 'xml', src: c`
<PropertyGroup>
  <!-- 2.4.0 -> 2.4.1   bug fix: safe to update
       2.4.1 -> 2.5.0   new optional feature: still compatible
       2.5.0 -> 3.0.0   breaking change: removed or changed public API or behaviour
       3.0.0-preview.2  prerelease: hidden by NuGet unless consumers opt in -->
  <Version>3.0.0-preview.2</Version>
</PropertyGroup>
` },
      { lang: 'sh', src: c`
# Package MinVer: the version is computed from the latest git tag at build time
git tag v2.5.0
dotnet pack -c Release        # -> Contoso.Shop.Client.2.5.0.nupkg

# Three commits later, no new tag yet:
dotnet pack -c Release        # -> Contoso.Shop.Client.2.5.1-alpha.0.3.nupkg
# A prerelease that can never be mistaken for a release; tag v2.6.0 when ready.
` },
      { lang: 'xml', src: c`
<PropertyGroup>
  <!-- Source Link for GitHub and Azure Repos is built into the .NET 8+ SDK.
       These settings make the package fully reproducible and debuggable. -->
  <PublishRepositoryUrl>true</PublishRepositoryUrl>
  <EmbedUntrackedSources>true</EmbedUntrackedSources>
  <ContinuousIntegrationBuild Condition="'$(CI)' == 'true'">true</ContinuousIntegrationBuild>
</PropertyGroup>
<!-- Consumers can now step (F11) into Contoso.Shop.Client and see the exact commit's source. -->
` },
      { name: 'Shop.Client.csproj', lang: 'xml', src: c`
<PropertyGroup>
  <PackageId>Contoso.Shop.Client</PackageId>
  <Description>Typed .NET client for the Contoso Shop API.</Description>
  <Authors>Contoso Platform Team</Authors>
  <PackageLicenseExpression>MIT</PackageLicenseExpression>
  <PackageReadmeFile>README.md</PackageReadmeFile>
  <RepositoryUrl>https://github.com/contoso/shop-client</RepositoryUrl>
  <PackageTags>ecommerce;api-client;shop</PackageTags>
  <IncludeSymbols>true</IncludeSymbols>
  <SymbolPackageFormat>snupkg</SymbolPackageFormat>
</PropertyGroup>
<ItemGroup>
  <None Include="../../README.md" Pack="true" PackagePath="/" />
</ItemGroup>
` },
      { lang: 'xml', src: c`
<PropertyGroup>
  <EnablePackageValidation>true</EnablePackageValidation>
  <PackageValidationBaselineVersion>2.5.0</PackageValidationBaselineVersion>
</PropertyGroup>

<!-- dotnet pack now compares the new package against 2.5.0 and fails on breaking changes:
     error CP0002: Member 'Contoso.Shop.Client.OrdersClient.GetAsync(int)' exists on
     [Baseline] lib/net8.0/Contoso.Shop.Client.dll but not on lib/net8.0/Contoso.Shop.Client.dll -->
` }
    ]
  },

  'publishing': {
    details: [
      "`dotnet publish` turns a project into a folder you can deploy: the compiled app, its dependencies, configuration files and static assets, with everything copied, trimmed or compiled according to the options you choose. The main decision is how much of .NET to take with you.",
      "### Framework-dependent or self-contained",
      "A **framework-dependent** app relies on a .NET runtime installed on the target machine or in the container base image. The output is small, the runtime is patched independently, and it is the default and usual choice for containers built on the official `aspnet` or `runtime` images. A **self-contained** app (`--self-contained -r <rid>`) includes the runtime for one specific OS and CPU, so the target needs no .NET installation, at the cost of a larger output and you shipping runtime patches yourself.",
      "### Single file, trimming and ReadyToRun",
      "`PublishSingleFile` bundles the app into one executable, which is convenient for CLI tools and desktop apps. Trimming (`PublishTrimmed`) removes unused framework and library code from self-contained apps, shrinking them significantly but requiring code that is trim-safe. ReadyToRun (`PublishReadyToRun`) precompiles IL to native code to improve startup while keeping the JIT for steady-state optimisation.",
      "### Native AOT and containers",
      "Native AOT (`PublishAot`) produces a fully native, self-contained executable with fast startup and low memory, with the restrictions covered in the Native AOT topic. The SDK can also publish straight to a container image without a Dockerfile (`dotnet publish /t:PublishContainer`), choosing an appropriate base image and pushing to a registry. Pick the combination that fits where and how the app runs."
    ]
  }
});
