/*
 * Sources for every topic, keyed by topic id: [title, url].
 * Primary sources first (Microsoft Learn, official library docs and repos),
 * then the canonical pattern catalogues and well-known articles.
 * Check them with: node tools/check-links.mjs
 */
DN.links = {
  /* ---------- Platform & Runtime ---------- */
  'what-is-dotnet': [
    ["Introduction to .NET", "https://learn.microsoft.com/en-us/dotnet/core/introduction"],
    [".NET support policy", "https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core"]
  ],
  'app-models': [
    ["What you can build with .NET", "https://dotnet.microsoft.com/en-us/"],
    ["Default templates for dotnet new", "https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-new-sdk-templates"]
  ],
  'dotnet-cli': [
    [".NET CLI overview", "https://learn.microsoft.com/en-us/dotnet/core/tools/"],
    ["dotnet sln command", "https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-sln"]
  ],
  'file-based-apps': [
    ["File-based apps", "https://learn.microsoft.com/en-us/dotnet/core/sdk/file-based-apps"],
    ["Announcing dotnet run app.cs", "https://devblogs.microsoft.com/dotnet/announcing-dotnet-run-app/"]
  ],
  'sdk-style-projects': [
    [".NET project SDKs", "https://learn.microsoft.com/en-us/dotnet/core/project-sdk/overview"],
    ["Customize your build by folder (Directory.Build.props)", "https://learn.microsoft.com/en-us/visualstudio/msbuild/customize-by-directory"],
    ["Central Package Management", "https://learn.microsoft.com/en-us/nuget/consume-packages/central-package-management"]
  ],
  'nuget': [
    ["What is NuGet?", "https://learn.microsoft.com/en-us/nuget/what-is-nuget"],
    ["Package source mapping", "https://learn.microsoft.com/en-us/nuget/consume-packages/package-source-mapping"]
  ],
  'assemblies-namespaces': [
    ["Assemblies in .NET", "https://learn.microsoft.com/en-us/dotnet/standard/assembly/"],
    ["Access modifiers", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/access-modifiers"]
  ],
  'compilation-pipeline': [
    ["Managed execution process", "https://learn.microsoft.com/en-us/dotnet/standard/managed-execution-process"],
    ["Runtime configuration options for compilation", "https://learn.microsoft.com/en-us/dotnet/core/runtime-config/compilation"],
    ["Native AOT deployment", "https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/"]
  ],
  'value-vs-reference': [
    ["Value types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/value-types"],
    ["Reference types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/reference-types"]
  ],
  'garbage-collector': [
    ["Fundamentals of garbage collection", "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/fundamentals"],
    ["Workstation and server garbage collection", "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/workstation-server-gc"],
    ["The large object heap", "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/large-object-heap"]
  ],
  'idisposable': [
    ["Implement a Dispose method", "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/implementing-dispose"],
    ["Implement a DisposeAsync method", "https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/implementing-disposeasync"]
  ],
  'exceptions': [
    ["Best practices for exceptions", "https://learn.microsoft.com/en-us/dotnet/standard/exceptions/best-practices-for-exceptions"],
    ["Exception-handling statements", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/exception-handling-statements"]
  ],

  /* ---------- C# Essentials ---------- */
  'program-structure': [
    ["Top-level statements", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/program-structure/top-level-statements"],
    ["The using directive (global usings)", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/using-directive"]
  ],
  'types-variables': [
    ["The C# type system", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/"],
    ["Floating-point numeric types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/floating-point-numeric-types"]
  ],
  'operators-expressions': [
    ["?? and ??= operators", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/null-coalescing-operator"],
    ["Member access and null-conditional operators", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/member-access-operators"],
    ["Indices and ranges", "https://learn.microsoft.com/en-us/dotnet/csharp/tutorials/ranges-indexes"]
  ],
  'control-flow': [
    ["Selection statements", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/selection-statements"],
    ["Iteration statements", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/iteration-statements"]
  ],
  'switch-expressions': [
    ["switch expression", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/switch-expression"],
    ["Pattern matching overview", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/functional/pattern-matching"]
  ],
  'methods-parameters': [
    ["Methods in C#", "https://learn.microsoft.com/en-us/dotnet/csharp/methods"],
    ["Method parameters and modifiers", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters"]
  ],
  'classes-objects': [
    ["Classes", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/classes"],
    ["Declare primary constructors", "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/tutorials/primary-constructors"]
  ],
  'properties': [
    ["Properties", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/properties"],
    ["required modifier", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/required"],
    ["field keyword", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/field"]
  ],
  'structs-records': [
    ["Records", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/record"],
    ["Structure types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/struct"],
    ["Choosing between class and struct", "https://learn.microsoft.com/en-us/dotnet/standard/design-guidelines/choosing-between-class-and-struct"]
  ],
  'inheritance': [
    ["Inheritance", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/object-oriented/inheritance"],
    ["Polymorphism", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/object-oriented/polymorphism"]
  ],
  'interfaces': [
    ["Interfaces", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/interfaces"],
    ["Default interface methods", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/interface-implementation/default-interface-methods-versions"]
  ],
  'strings': [
    ["Strings and string literals", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/strings/"],
    ["Raw string literals", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/tokens/raw-string"],
    ["Best practices for comparing strings", "https://learn.microsoft.com/en-us/dotnet/standard/base-types/best-practices-strings"]
  ],
  'collections': [
    ["Collections and data structures", "https://learn.microsoft.com/en-us/dotnet/standard/collections/"],
    ["Selecting a collection class", "https://learn.microsoft.com/en-us/dotnet/standard/collections/selecting-a-collection-class"]
  ],
  'nullable': [
    ["Nullable reference types", "https://learn.microsoft.com/en-us/dotnet/csharp/nullable-references"],
    ["Attributes for nullable static analysis", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/attributes/nullable-analysis"]
  ],
  'enums': [
    ["Enumeration types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/enum"],
    ["FlagsAttribute", "https://learn.microsoft.com/en-us/dotnet/api/system.flagsattribute"]
  ],
  'tuples': [
    ["Tuple types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/value-tuples"],
    ["Deconstructing tuples and other types", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/functional/deconstruct"]
  ],
  'dates-times': [
    ["Choose between DateTime, DateOnly, DateTimeOffset, TimeSpan, TimeOnly and TimeZoneInfo", "https://learn.microsoft.com/en-us/dotnet/standard/datetime/choosing-between-datetime"],
    ["How to use DateOnly and TimeOnly", "https://learn.microsoft.com/en-us/dotnet/standard/datetime/how-to-use-dateonly-timeonly"],
    ["What is TimeProvider?", "https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview"]
  ],
  'csharp-versions': [
    ["The history of C#", "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-version-history"],
    ["What's new in C# 14", "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14"]
  ],

  /* ---------- Intermediate C# ---------- */
  'generics': [
    ["Generic types and methods", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/generics"],
    ["Constraints on type parameters", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/generics/constraints-on-type-parameters"]
  ],
  'variance': [
    ["Covariance and contravariance in generics", "https://learn.microsoft.com/en-us/dotnet/standard/generics/covariance-and-contravariance"],
    ["Covariance and contravariance (C#)", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/concepts/covariance-contravariance/"]
  ],
  'delegates-lambdas': [
    ["Lambda expressions", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/lambda-expressions"],
    ["Delegates", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/delegates/"],
    ["Local functions", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/local-functions"]
  ],
  'events': [
    ["Handling and raising events", "https://learn.microsoft.com/en-us/dotnet/standard/events/"],
    ["Events (C# programming guide)", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/events/"]
  ],
  'linq': [
    ["Language Integrated Query (LINQ)", "https://learn.microsoft.com/en-us/dotnet/csharp/linq/"],
    ["Standard query operators", "https://learn.microsoft.com/en-us/dotnet/csharp/linq/standard-query-operators/"]
  ],
  'deferred-execution': [
    ["Deferred execution and lazy evaluation", "https://learn.microsoft.com/en-us/dotnet/standard/linq/deferred-execution-lazy-evaluation"],
    ["Standard query operators: classification by execution", "https://learn.microsoft.com/en-us/dotnet/csharp/linq/standard-query-operators/"]
  ],
  'ienumerable-iqueryable': [
    ["Client vs. server evaluation (EF Core)", "https://learn.microsoft.com/en-us/ef/core/querying/client-eval"],
    ["IQueryable<T> interface", "https://learn.microsoft.com/en-us/dotnet/api/system.linq.iqueryable-1"]
  ],
  'iterators-yield': [
    ["Iterators", "https://learn.microsoft.com/en-us/dotnet/csharp/iterators"],
    ["yield statement", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/yield"]
  ],
  'extension-methods': [
    ["Extension members", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/classes-and-structs/extension-methods"],
    ["extension keyword (C# 14)", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/extension"]
  ],
  'pattern-matching': [
    ["Patterns reference", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/patterns"],
    ["Pattern matching overview", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/functional/pattern-matching"]
  ],
  'records-immutability': [
    ["Introduction to record types", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/records"],
    ["with expression", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/with-expression"],
    ["System.Collections.Immutable", "https://learn.microsoft.com/en-us/dotnet/api/system.collections.immutable"]
  ],
  'equality': [
    ["Equality comparisons", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/statements-expressions-operators/equality-comparisons"],
    ["How to define value equality for a type", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/statements-expressions-operators/how-to-define-value-equality-for-a-type"]
  ],
  'operator-overloading': [
    ["Operator overloading", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/operator-overloading"],
    ["User-defined conversion operators", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/user-defined-conversion-operators"]
  ],
  'attributes-reflection': [
    ["Attributes and reflection", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/reflection-and-attributes/"],
    ["Define and read custom attributes", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/reflection-and-attributes/attribute-tutorial"]
  ],
  'modern-syntax': [
    ["Collection expressions", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/operators/collection-expressions"],
    ["What's new in C# 12", "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-12"],
    ["What's new in C# 13", "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-13"]
  ],

  /* ---------- Advanced C# & Runtime ---------- */
  'span-memory': [
    ["Memory- and span-related types", "https://learn.microsoft.com/en-us/dotnet/standard/memory-and-spans/"],
    ["Memory<T> and Span<T> usage guidelines", "https://learn.microsoft.com/en-us/dotnet/standard/memory-and-spans/memory-t-usage-guidelines"]
  ],
  'ref-structs': [
    ["ref struct types", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/ref-struct"],
    ["ref keyword", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/ref"],
    ["Reduce memory allocations using new C# features", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/performance/"]
  ],
  'boxing-allocations': [
    ["Boxing and unboxing", "https://learn.microsoft.com/en-us/dotnet/csharp/programming-guide/types/boxing-and-unboxing"],
    ["Reduce memory allocations using new C# features", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/performance/"]
  ],
  'struct-performance': [
    ["Structure types (readonly structs, inline arrays)", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/builtin-types/struct"],
    ["Method parameters (in modifier)", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/keywords/method-parameters"],
    ["Reduce memory allocations using new C# features", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/performance/"]
  ],
  'array-pool-object-pool': [
    ["ArrayPool<T> class", "https://learn.microsoft.com/en-us/dotnet/api/system.buffers.arraypool-1"],
    ["Object reuse with ObjectPool", "https://learn.microsoft.com/en-us/aspnet/core/performance/objectpool"],
    ["RecyclableMemoryStream", "https://github.com/microsoft/Microsoft.IO.RecyclableMemoryStream"]
  ],
  'generic-math': [
    ["Generic math", "https://learn.microsoft.com/en-us/dotnet/standard/generics/math"],
    ["Explore static virtual members in interfaces", "https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/tutorials/static-virtual-interface-members"]
  ],
  'source-generators': [
    ["Source generators overview", "https://learn.microsoft.com/en-us/dotnet/csharp/roslyn-sdk/source-generators-overview"],
    ["Incremental generators design document", "https://github.com/dotnet/roslyn/blob/main/docs/features/incremental-generators.md"]
  ],
  'expression-trees': [
    ["Expression trees", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/expression-trees/"],
    ["ExpressionVisitor class", "https://learn.microsoft.com/en-us/dotnet/api/system.linq.expressions.expressionvisitor"]
  ],
  'dynamic-dlr': [
    ["Using type dynamic", "https://learn.microsoft.com/en-us/dotnet/csharp/advanced-topics/interop/using-type-dynamic"],
    ["Dynamic Language Runtime overview", "https://learn.microsoft.com/en-us/dotnet/framework/reflection-and-codedom/dynamic-language-runtime-overview"]
  ],
  'unsafe-code': [
    ["Unsafe code, pointer types and function pointers", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/unsafe-code"],
    ["MemoryMarshal class", "https://learn.microsoft.com/en-us/dotnet/api/system.runtime.interopservices.memorymarshal"]
  ],
  'interop-pinvoke': [
    ["Platform Invoke (P/Invoke)", "https://learn.microsoft.com/en-us/dotnet/standard/native-interop/pinvoke"],
    ["P/Invoke source generation (LibraryImport)", "https://learn.microsoft.com/en-us/dotnet/standard/native-interop/pinvoke-source-generation"]
  ],
  'native-aot-trimming': [
    ["Native AOT deployment", "https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/"],
    ["Prepare .NET libraries for trimming", "https://learn.microsoft.com/en-us/dotnet/core/deploying/trimming/prepare-libraries-for-trimming"],
    ["ASP.NET Core support for Native AOT", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/native-aot"]
  ],
  'simd-vectors': [
    ["Use SIMD-accelerated numeric types", "https://learn.microsoft.com/en-us/dotnet/standard/simd"],
    ["TensorPrimitives class", "https://learn.microsoft.com/en-us/dotnet/api/system.numerics.tensors.tensorprimitives"]
  ],
  'assembly-load-context': [
    ["Understanding AssemblyLoadContext", "https://learn.microsoft.com/en-us/dotnet/core/dependency-loading/understanding-assemblyloadcontext"],
    ["Create a .NET application with plugins", "https://learn.microsoft.com/en-us/dotnet/core/tutorials/creating-app-with-plugin-support"],
    ["Assembly unloadability", "https://learn.microsoft.com/en-us/dotnet/standard/assembly/unloadability"]
  ],

  /* ---------- Async & Concurrency ---------- */
  'threads-threadpool': [
    ["The managed thread pool", "https://learn.microsoft.com/en-us/dotnet/standard/threading/the-managed-thread-pool"],
    ["Managed threading basics", "https://learn.microsoft.com/en-us/dotnet/standard/threading/managed-threading-basics"]
  ],
  'tasks': [
    ["Task-based asynchronous programming", "https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/task-based-asynchronous-programming"],
    ["Task.WhenEach method", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.tasks.task.wheneach"]
  ],
  'async-await': [
    ["Asynchronous programming with async and await", "https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/"],
    ["Task asynchronous programming model", "https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/task-asynchronous-programming-model"],
    ["How async/await really works in C#", "https://devblogs.microsoft.com/dotnet/how-async-await-really-works/"]
  ],
  'cancellation': [
    ["Cancellation in managed threads", "https://learn.microsoft.com/en-us/dotnet/standard/threading/cancellation-in-managed-threads"],
    ["Cancel async tasks after a period of time", "https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/cancel-async-tasks-after-a-period-of-time"]
  ],
  'configureawait': [
    ["ConfigureAwait FAQ", "https://devblogs.microsoft.com/dotnet/configureawait-faq/"],
    ["ConfigureAwaitOptions enum", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.tasks.configureawaitoptions"]
  ],
  'valuetask': [
    ["Understanding the whys, whats and whens of ValueTask", "https://devblogs.microsoft.com/dotnet/understanding-the-whys-whats-and-whens-of-valuetask/"],
    ["ValueTask<TResult> struct", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.tasks.valuetask-1"]
  ],
  'async-streams': [
    ["Generate and consume async streams", "https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/generate-consume-asynchronous-stream"],
    ["IAsyncEnumerable<T> interface", "https://learn.microsoft.com/en-us/dotnet/api/system.collections.generic.iasyncenumerable-1"]
  ],
  'parallelism': [
    ["Data parallelism (Task Parallel Library)", "https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/data-parallelism-task-parallel-library"],
    ["Introduction to PLINQ", "https://learn.microsoft.com/en-us/dotnet/standard/parallel-programming/introduction-to-plinq"],
    ["Parallel.ForEachAsync method", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.tasks.parallel.foreachasync"]
  ],
  'locking': [
    ["lock statement", "https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/statements/lock"],
    ["Overview of synchronization primitives", "https://learn.microsoft.com/en-us/dotnet/standard/threading/overview-of-synchronization-primitives"],
    ["SemaphoreSlim class", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.semaphoreslim"]
  ],
  'concurrent-collections': [
    ["Thread-safe collections", "https://learn.microsoft.com/en-us/dotnet/standard/collections/thread-safe/"],
    ["Add and remove items from a ConcurrentDictionary", "https://learn.microsoft.com/en-us/dotnet/standard/collections/thread-safe/how-to-add-and-remove-items"]
  ],
  'channels': [
    ["System.Threading.Channels library", "https://learn.microsoft.com/en-us/dotnet/core/extensions/channels"],
    ["An introduction to System.Threading.Channels", "https://devblogs.microsoft.com/dotnet/an-introduction-to-system-threading-channels/"]
  ],
  'async-pitfalls': [
    ["Async guidance (David Fowler)", "https://github.com/davidfowl/AspNetCoreDiagnosticScenarios/blob/master/AsyncGuidance.md"],
    ["Async/await best practices (MSDN Magazine)", "https://learn.microsoft.com/en-us/archive/msdn-magazine/2013/march/async-await-best-practices-in-asynchronous-programming"]
  ],
  'timers': [
    ["Timers", "https://learn.microsoft.com/en-us/dotnet/standard/threading/timers"],
    ["PeriodicTimer class", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.periodictimer"],
    ["What is TimeProvider?", "https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview"]
  ],
  'memory-model': [
    [".NET memory model specification", "https://github.com/dotnet/runtime/blob/main/docs/design/specs/Memory-model.md"],
    ["Volatile class", "https://learn.microsoft.com/en-us/dotnet/api/system.threading.volatile"]
  ],

  /* ---------- ASP.NET Core ---------- */
  'hosting-program': [
    ["ASP.NET Core fundamentals overview", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/"],
    [".NET Generic Host", "https://learn.microsoft.com/en-us/dotnet/core/extensions/generic-host"]
  ],
  'dependency-injection': [
    ["Dependency injection in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/dependency-injection"],
    ["Dependency injection guidelines", "https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection-guidelines"]
  ],
  'configuration': [
    ["Configuration in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/"],
    ["Safe storage of app secrets in development", "https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets"]
  ],
  'options-pattern': [
    ["Options pattern in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/configuration/options"],
    ["Options pattern in .NET", "https://learn.microsoft.com/en-us/dotnet/core/extensions/options"]
  ],
  'logging': [
    ["Logging in .NET and ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/logging/"],
    ["Compile-time logging source generation", "https://learn.microsoft.com/en-us/dotnet/core/extensions/logger-message-generator"]
  ],
  'middleware': [
    ["ASP.NET Core middleware", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/"],
    ["Write custom middleware", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/write"]
  ],
  'minimal-apis': [
    ["Minimal APIs quick reference", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis"],
    ["Create responses in Minimal API applications", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/responses"],
    ["Route handlers and route groups", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/route-handlers"]
  ],
  'controllers': [
    ["Create web APIs with ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/web-api/"],
    ["Model binding", "https://learn.microsoft.com/en-us/aspnet/core/mvc/models/model-binding"],
    ["Model validation", "https://learn.microsoft.com/en-us/aspnet/core/mvc/models/validation"]
  ],
  'routing': [
    ["Routing in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/routing"]
  ],
  'filters': [
    ["Filters in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/mvc/controllers/filters"],
    ["Filters in Minimal API apps", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/minimal-apis/min-api-filters"]
  ],
  'error-handling': [
    ["Handle errors in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/error-handling"],
    ["Handle errors in ASP.NET Core APIs", "https://learn.microsoft.com/en-us/aspnet/core/web-api/handle-errors"],
    ["RFC 9457: Problem Details for HTTP APIs", "https://www.rfc-editor.org/rfc/rfc9457.html"]
  ],
  'authentication': [
    ["Overview of ASP.NET Core authentication", "https://learn.microsoft.com/en-us/aspnet/core/security/authentication/"],
    ["Configure JWT bearer authentication", "https://learn.microsoft.com/en-us/aspnet/core/security/authentication/configure-jwt-bearer-authentication"]
  ],
  'authorization': [
    ["Policy-based authorization", "https://learn.microsoft.com/en-us/aspnet/core/security/authorization/policies"],
    ["Resource-based authorization", "https://learn.microsoft.com/en-us/aspnet/core/security/authorization/resourcebased"]
  ],
  'cors': [
    ["Enable CORS in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/security/cors"],
    ["Cross-Origin Resource Sharing (MDN)", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS"]
  ],
  'rate-limiting': [
    ["Rate limiting middleware in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit"]
  ],
  'web-caching': [
    ["Output caching middleware", "https://learn.microsoft.com/en-us/aspnet/core/performance/caching/output"],
    ["HybridCache library", "https://learn.microsoft.com/en-us/aspnet/core/performance/caching/hybrid"]
  ],
  'health-checks': [
    ["Health checks in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/health-checks"],
    ["AspNetCore.Diagnostics.HealthChecks", "https://github.com/Xabaril/AspNetCore.Diagnostics.HealthChecks"]
  ],
  'background-services': [
    ["Background tasks with hosted services", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/host/hosted-services"],
    ["Worker services in .NET", "https://learn.microsoft.com/en-us/dotnet/core/extensions/workers"]
  ],
  'httpclient-factory': [
    ["IHttpClientFactory with .NET", "https://learn.microsoft.com/en-us/dotnet/core/extensions/httpclient-factory"],
    ["Guidelines for using HttpClient", "https://learn.microsoft.com/en-us/dotnet/fundamentals/networking/http/httpclient-guidelines"],
    ["Build resilient HTTP apps", "https://learn.microsoft.com/en-us/dotnet/core/resilience/http-resilience"]
  ],
  'openapi': [
    ["OpenAPI support in ASP.NET Core API apps", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/openapi/overview"],
    ["Scalar API reference", "https://github.com/scalar/scalar"]
  ],
  'api-versioning': [
    ["ASP.NET API Versioning", "https://github.com/dotnet/aspnet-api-versioning"],
    ["API Versioning wiki", "https://github.com/dotnet/aspnet-api-versioning/wiki"]
  ],
  'signalr': [
    ["Overview of ASP.NET Core SignalR", "https://learn.microsoft.com/en-us/aspnet/core/signalr/introduction"],
    ["Send messages from outside a hub", "https://learn.microsoft.com/en-us/aspnet/core/signalr/hubcontext"]
  ],
  'grpc': [
    ["gRPC on .NET", "https://learn.microsoft.com/en-us/aspnet/core/grpc/"],
    ["gRPC C# documentation", "https://grpc.io/docs/languages/csharp/"]
  ],
  'blazor': [
    ["ASP.NET Core Blazor", "https://learn.microsoft.com/en-us/aspnet/core/blazor/"],
    ["Blazor render modes", "https://learn.microsoft.com/en-us/aspnet/core/blazor/components/render-modes"]
  ],

  /* ---------- Data Access ---------- */
  'ado-net': [
    ["ADO.NET overview", "https://learn.microsoft.com/en-us/dotnet/framework/data/adonet/ado-net-overview"],
    ["Microsoft.Data.SqlClient", "https://learn.microsoft.com/en-us/sql/connect/ado-net/microsoft-ado-net-sql-server"],
    ["Npgsql documentation", "https://www.npgsql.org/doc/"]
  ],
  'efcore-basics': [
    ["Entity Framework Core overview", "https://learn.microsoft.com/en-us/ef/core/"],
    ["Migrations overview", "https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/"]
  ],
  'efcore-modeling': [
    ["Creating and configuring a model", "https://learn.microsoft.com/en-us/ef/core/modeling/"],
    ["Value conversions", "https://learn.microsoft.com/en-us/ef/core/modeling/value-conversions"],
    ["What's new in EF Core 8 (complex types)", "https://learn.microsoft.com/en-us/ef/core/what-is-new/ef-core-8.0/whatsnew"]
  ],
  'efcore-relationships': [
    ["Introduction to relationships", "https://learn.microsoft.com/en-us/ef/core/modeling/relationships"],
    ["Loading related data", "https://learn.microsoft.com/en-us/ef/core/querying/related-data/"],
    ["Single vs. split queries", "https://learn.microsoft.com/en-us/ef/core/querying/single-split-queries"]
  ],
  'efcore-performance': [
    ["Performance introduction", "https://learn.microsoft.com/en-us/ef/core/performance/"],
    ["Efficient querying", "https://learn.microsoft.com/en-us/ef/core/performance/efficient-querying"],
    ["ExecuteUpdate and ExecuteDelete", "https://learn.microsoft.com/en-us/ef/core/saving/execute-insert-update-delete"]
  ],
  'efcore-concurrency': [
    ["Handling concurrency conflicts", "https://learn.microsoft.com/en-us/ef/core/saving/concurrency"]
  ],
  'efcore-advanced': [
    ["Global query filters", "https://learn.microsoft.com/en-us/ef/core/querying/filters"],
    ["Interceptors", "https://learn.microsoft.com/en-us/ef/core/logging-events-diagnostics/interceptors"],
    ["SQL queries", "https://learn.microsoft.com/en-us/ef/core/querying/sql-queries"]
  ],
  'dapper': [
    ["Dapper on GitHub", "https://github.com/DapperLib/Dapper"],
    ["Learn Dapper", "https://www.learndapper.com/"]
  ],
  'transactions': [
    ["Using transactions (EF Core)", "https://learn.microsoft.com/en-us/ef/core/saving/transactions"],
    ["Connection resiliency", "https://learn.microsoft.com/en-us/ef/core/miscellaneous/connection-resiliency"]
  ],
  'redis-cache': [
    ["Distributed caching in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/performance/caching/distributed"],
    ["StackExchange.Redis on GitHub", "https://github.com/StackExchange/StackExchange.Redis"]
  ],
  'migrations-deploy': [
    ["Applying migrations", "https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying"]
  ],
  'nosql': [
    ["MongoDB C# driver", "https://www.mongodb.com/docs/drivers/csharp/current/"],
    ["EF Core Azure Cosmos DB provider", "https://learn.microsoft.com/en-us/ef/core/providers/cosmos/"]
  ],

  /* ---------- Testing ---------- */
  'unit-testing-xunit': [
    ["xUnit.net", "https://xunit.net/"],
    ["Unit testing C# with xUnit", "https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-csharp-with-xunit"]
  ],
  'test-frameworks': [
    ["Testing in .NET", "https://learn.microsoft.com/en-us/dotnet/core/testing/"],
    ["NUnit", "https://nunit.org/"],
    ["MSTest overview", "https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-mstest-intro"],
    ["TUnit on GitHub", "https://github.com/thomhurst/TUnit"]
  ],
  'test-structure': [
    ["Unit testing best practices", "https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-best-practices"]
  ],
  'mocking': [
    ["NSubstitute", "https://nsubstitute.github.io/"],
    ["Moq on GitHub", "https://github.com/devlooped/moq"],
    ["Mocks Aren't Stubs (Martin Fowler)", "https://martinfowler.com/articles/mocksArentStubs.html"]
  ],
  'assertions': [
    ["Shouldly", "https://github.com/shouldly/shouldly"],
    ["AwesomeAssertions", "https://github.com/AwesomeAssertions/AwesomeAssertions"],
    ["FluentAssertions", "https://fluentassertions.com/"]
  ],
  'integration-tests': [
    ["Integration tests in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/test/integration-tests"]
  ],
  'testcontainers': [
    ["Testcontainers for .NET", "https://dotnet.testcontainers.org/"],
    ["Testcontainers", "https://testcontainers.com/"]
  ],
  'test-data': [
    ["Bogus", "https://github.com/bchavez/Bogus"],
    ["AutoFixture", "https://github.com/AutoFixture/AutoFixture"]
  ],
  'snapshot-testing': [
    ["Verify", "https://github.com/VerifyTests/Verify"]
  ],
  'architecture-tests': [
    ["NetArchTest", "https://github.com/BenMorris/NetArchTest"],
    ["ArchUnitNET", "https://github.com/TNG/ArchUnitNET"]
  ],
  'mutation-testing': [
    ["Stryker.NET introduction", "https://stryker-mutator.io/docs/stryker-net/introduction/"]
  ],
  'benchmarking': [
    ["BenchmarkDotNet", "https://benchmarkdotnet.org/"],
    ["BenchmarkDotNet on GitHub", "https://github.com/dotnet/BenchmarkDotNet"]
  ],
  'tdd': [
    ["Test-Driven Development (Martin Fowler)", "https://martinfowler.com/bliki/TestDrivenDevelopment.html"],
    ["Unit testing best practices", "https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-best-practices"]
  ],
  'testing-time': [
    ["What is TimeProvider?", "https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview"],
    ["FakeTimeProvider class", "https://learn.microsoft.com/en-us/dotnet/api/microsoft.extensions.time.testing.faketimeprovider"]
  ],
  'code-coverage': [
    ["Use code coverage for unit testing", "https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-code-coverage"],
    ["Coverlet", "https://github.com/coverlet-coverage/coverlet"],
    ["ReportGenerator", "https://github.com/danielpalme/ReportGenerator"]
  ],

  /* ---------- Tooling & DevOps ---------- */
  'ides': [
    ["Visual Studio", "https://visualstudio.microsoft.com/"],
    ["JetBrains Rider", "https://www.jetbrains.com/rider/"],
    ["Get started with C# in VS Code", "https://code.visualstudio.com/docs/csharp/get-started"]
  ],
  'analyzers-editorconfig': [
    ["Code analysis in .NET", "https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/overview"],
    ["Code-style rule options", "https://learn.microsoft.com/en-us/dotnet/fundamentals/code-analysis/code-style-rule-options"],
    ["dotnet format", "https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-format"]
  ],
  'debugging': [
    ["Debugger feature tour", "https://learn.microsoft.com/en-us/visualstudio/debugger/debugger-feature-tour"],
    ["Use breakpoints", "https://learn.microsoft.com/en-us/visualstudio/debugger/using-breakpoints"],
    ["DebuggerDisplay attribute", "https://learn.microsoft.com/en-us/visualstudio/debugger/using-the-debuggerdisplay-attribute"]
  ],
  'diagnostics-tools': [
    ["Diagnostics overview", "https://learn.microsoft.com/en-us/dotnet/core/diagnostics/"],
    ["dotnet-counters", "https://learn.microsoft.com/en-us/dotnet/core/diagnostics/dotnet-counters"],
    ["Debug a memory leak", "https://learn.microsoft.com/en-us/dotnet/core/diagnostics/debug-memory-leak"]
  ],
  'global-local-tools': [
    ["How to manage .NET tools", "https://learn.microsoft.com/en-us/dotnet/core/tools/global-tools"],
    ["dotnet tool exec (dnx)", "https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-tool-exec"]
  ],
  'hot-reload': [
    [".NET Hot Reload support for ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/test/hot-reload"],
    ["dotnet watch", "https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-watch"]
  ],
  'github-actions': [
    ["GitHub Actions and .NET", "https://learn.microsoft.com/en-us/dotnet/devops/github-actions-overview"],
    ["actions/setup-dotnet", "https://github.com/actions/setup-dotnet"]
  ],
  'docker': [
    ["Containerize a .NET app", "https://learn.microsoft.com/en-us/dotnet/core/docker/introduction"],
    ["Containerize an app with dotnet publish", "https://learn.microsoft.com/en-us/dotnet/core/containers/sdk-publish"],
    [".NET Docker images", "https://github.com/dotnet/dotnet-docker"]
  ],
  'aspire': [
    ["Aspire documentation", "https://aspire.dev/"],
    ["Aspire on GitHub", "https://github.com/microsoft/aspire"],
    ["Docker Compose documentation", "https://docs.docker.com/compose/"]
  ],
  'opentelemetry': [
    [".NET observability with OpenTelemetry", "https://learn.microsoft.com/en-us/dotnet/core/diagnostics/observability-with-otel"],
    ["Creating metrics", "https://learn.microsoft.com/en-us/dotnet/core/diagnostics/metrics-instrumentation"],
    ["OpenTelemetry .NET", "https://opentelemetry.io/docs/languages/dotnet/"]
  ],
  'versioning-releasing': [
    ["Semantic Versioning", "https://semver.org/"],
    ["Open-source library guidance", "https://learn.microsoft.com/en-us/dotnet/standard/library-guidance/"],
    ["Package validation", "https://learn.microsoft.com/en-us/dotnet/fundamentals/apicompat/package-validation/overview"]
  ],
  'publishing': [
    ["Application publishing overview", "https://learn.microsoft.com/en-us/dotnet/core/deploying/"],
    ["Single-file deployment", "https://learn.microsoft.com/en-us/dotnet/core/deploying/single-file/overview"],
    ["Runtime identifier (RID) catalog", "https://learn.microsoft.com/en-us/dotnet/core/rid-catalog"]
  ],

  /* ---------- Popular Libraries ---------- */
  'serilog': [
    ["Serilog", "https://serilog.net/"],
    ["Serilog.AspNetCore", "https://github.com/serilog/serilog-aspnetcore"]
  ],
  'system-text-json': [
    ["System.Text.Json overview", "https://learn.microsoft.com/en-us/dotnet/standard/serialization/system-text-json/overview"],
    ["Source generation in System.Text.Json", "https://learn.microsoft.com/en-us/dotnet/standard/serialization/system-text-json/source-generation"],
    ["Polymorphic serialization", "https://learn.microsoft.com/en-us/dotnet/standard/serialization/system-text-json/polymorphism"]
  ],
  'mediatr': [
    ["MediatR on GitHub", "https://github.com/LuckyPennySoftware/MediatR"],
    ["AutoMapper and MediatR going commercial", "https://www.jimmybogard.com/automapper-and-mediatr-going-commercial/"],
    ["Mediator (source-generated)", "https://github.com/martinothamar/Mediator"]
  ],
  'object-mapping': [
    ["Mapperly", "https://mapperly.riok.app/"],
    ["Mapster", "https://github.com/MapsterMapper/Mapster"],
    ["AutoMapper", "https://automapper.io/"]
  ],
  'fluentvalidation': [
    ["FluentValidation documentation", "https://docs.fluentvalidation.net/en/latest/"],
    ["FluentValidation on GitHub", "https://github.com/FluentValidation/FluentValidation"]
  ],
  'polly-resilience': [
    ["Polly documentation", "https://www.pollydocs.org/"],
    ["Introduction to resilient app development", "https://learn.microsoft.com/en-us/dotnet/core/resilience/"]
  ],
  'messaging-libraries': [
    ["MassTransit", "https://masstransit.io/"],
    ["Wolverine", "https://wolverinefx.net/"],
    ["NServiceBus", "https://particular.net/nservicebus"],
    ["Rebus", "https://github.com/rebus-org/Rebus"]
  ],
  'background-jobs': [
    ["Hangfire", "https://www.hangfire.io/"],
    ["Quartz.NET", "https://www.quartz-scheduler.net/"]
  ],
  'refit': [
    ["Refit on GitHub", "https://github.com/reactiveui/refit"]
  ],
  'scrutor': [
    ["Scrutor on GitHub", "https://github.com/khellang/Scrutor"]
  ],
  'result-libraries': [
    ["ErrorOr", "https://github.com/error-or/error-or"],
    ["OneOf", "https://github.com/mcintyre321/OneOf"],
    ["FluentResults", "https://github.com/altmann/FluentResults"]
  ],
  'yarp': [
    ["YARP overview", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/servers/yarp/yarp-overview"],
    ["YARP on GitHub", "https://github.com/dotnet/yarp"]
  ],
  'identity-libraries': [
    ["Introduction to ASP.NET Core Identity", "https://learn.microsoft.com/en-us/aspnet/core/security/authentication/identity"],
    ["Duende IdentityServer", "https://duendesoftware.com/products/identityserver"],
    ["OpenIddict", "https://documentation.openiddict.com/"]
  ],
  'utility-libraries': [
    ["Humanizer", "https://github.com/Humanizr/Humanizer"],
    ["Noda Time", "https://nodatime.org/"],
    ["CsvHelper", "https://joshclose.github.io/CsvHelper/"],
    ["Spectre.Console", "https://spectreconsole.net/"]
  ],
  'dotnet-ai': [
    ["Microsoft.Extensions.AI libraries", "https://learn.microsoft.com/en-us/dotnet/ai/microsoft-extensions-ai"],
    ["Microsoft Agent Framework", "https://learn.microsoft.com/en-us/agent-framework/overview/agent-framework-overview"]
  ],

  /* ---------- Performance & Security ---------- */
  'performance-mindset': [
    ["ASP.NET Core best practices", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/best-practices"],
    ["Performance improvements in .NET 10", "https://devblogs.microsoft.com/dotnet/performance-improvements-in-net-10/"]
  ],
  'string-performance': [
    ["SearchValues<T> class", "https://learn.microsoft.com/en-us/dotnet/api/system.buffers.searchvalues-1"],
    ["String interpolation in C# 10 and .NET 6", "https://devblogs.microsoft.com/dotnet/string-interpolation-in-c-10-and-net-6/"],
    ["String.Create method", "https://learn.microsoft.com/en-us/dotnet/api/system.string.create"]
  ],
  'collection-performance': [
    ["System.Collections.Frozen", "https://learn.microsoft.com/en-us/dotnet/api/system.collections.frozen"],
    ["CollectionsMarshal class", "https://learn.microsoft.com/en-us/dotnet/api/system.runtime.interopservices.collectionsmarshal"]
  ],
  'memory-caching': [
    ["Cache in-memory in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/performance/caching/memory"],
    ["Caching in .NET", "https://learn.microsoft.com/en-us/dotnet/core/extensions/caching"]
  ],
  'owasp-aspnet': [
    ["OWASP Top 10", "https://owasp.org/projects/top-ten"],
    ["OWASP .NET Security Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/DotNet_Security_Cheat_Sheet.html"],
    ["Prevent CSRF attacks in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/security/anti-request-forgery"]
  ],
  'secrets-management': [
    ["Safe storage of app secrets in development", "https://learn.microsoft.com/en-us/aspnet/core/security/app-secrets"],
    ["Azure Key Vault configuration provider", "https://learn.microsoft.com/en-us/aspnet/core/security/key-vault-configuration"]
  ],
  'password-hashing': [
    ["OWASP Password Storage Cheat Sheet", "https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html"],
    ["Hash passwords in ASP.NET Core", "https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/consumer-apis/password-hashing"]
  ],
  'cryptography': [
    [".NET cryptography model", "https://learn.microsoft.com/en-us/dotnet/standard/security/cryptography-model"],
    ["ASP.NET Core Data Protection overview", "https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/introduction"],
    ["AesGcm class", "https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.aesgcm"]
  ],
  'regex': [
    ["Regular expression source generators", "https://learn.microsoft.com/en-us/dotnet/standard/base-types/regular-expression-source-generators"],
    ["Best practices for regular expressions", "https://learn.microsoft.com/en-us/dotnet/standard/base-types/best-practices-regex"],
    ["ReDoS (OWASP)", "https://community.owasp.org/attacks/Regular_expression_Denial_of_Service_-_ReDoS"]
  ],

  /* ---------- Design Principles ---------- */
  'srp': [
    ["The Single Responsibility Principle (Robert C. Martin)", "https://blog.cleancoder.com/uncle-bob/2014/05/08/SingleReponsibilityPrinciple.html"],
    ["Architectural principles (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/architectural-principles"]
  ],
  'ocp': [
    ["The Open Closed Principle (Robert C. Martin)", "https://blog.cleancoder.com/uncle-bob/2014/05/12/TheOpenClosedPrinciple.html"],
    ["Architectural principles (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/architectural-principles"]
  ],
  'lsp': [
    ["Liskov substitution principle", "https://en.wikipedia.org/wiki/Liskov_substitution_principle"]
  ],
  'isp': [
    ["Interface segregation principle", "https://en.wikipedia.org/wiki/Interface_segregation_principle"]
  ],
  'dip': [
    ["Architectural principles: dependency inversion (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/architectural-principles"],
    ["Dependency inversion principle", "https://en.wikipedia.org/wiki/Dependency_inversion_principle"]
  ],
  'dry-kiss-yagni': [
    ["Yagni (Martin Fowler)", "https://martinfowler.com/bliki/Yagni.html"],
    ["Don't repeat yourself", "https://en.wikipedia.org/wiki/Don%27t_repeat_yourself"],
    ["KISS principle", "https://en.wikipedia.org/wiki/KISS_principle"]
  ],
  'composition-over-inheritance': [
    ["Composition over inheritance", "https://en.wikipedia.org/wiki/Composition_over_inheritance"]
  ],
  'law-of-demeter': [
    ["Tell Don't Ask (Martin Fowler)", "https://martinfowler.com/bliki/TellDontAsk.html"],
    ["Law of Demeter", "https://en.wikipedia.org/wiki/Law_of_Demeter"]
  ],
  'cohesion-coupling': [
    ["Coupling", "https://en.wikipedia.org/wiki/Coupling_(computer_programming)"],
    ["Cohesion", "https://en.wikipedia.org/wiki/Cohesion_(computer_science)"]
  ],
  'clean-code': [
    ["C# coding conventions", "https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/coding-style/coding-conventions"],
    ["Naming guidelines", "https://learn.microsoft.com/en-us/dotnet/standard/design-guidelines/naming-guidelines"]
  ],
  'code-smells': [
    ["Code smells catalogue", "https://refactoring.guru/refactoring/smells"],
    ["Refactoring catalog (Martin Fowler)", "https://refactoring.com/catalog/"]
  ],

  /* ---------- Creational Patterns ---------- */
  'singleton': [
    ["Singleton", "https://refactoring.guru/design-patterns/singleton"],
    ["Service lifetimes in .NET DI", "https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection"]
  ],
  'factory-method': [
    ["Factory Method", "https://refactoring.guru/design-patterns/factory-method"]
  ],
  'abstract-factory': [
    ["Abstract Factory", "https://refactoring.guru/design-patterns/abstract-factory"],
    ["DbProviderFactory class", "https://learn.microsoft.com/en-us/dotnet/api/system.data.common.dbproviderfactory"]
  ],
  'builder': [
    ["Builder", "https://refactoring.guru/design-patterns/builder"]
  ],
  'prototype': [
    ["Prototype", "https://refactoring.guru/design-patterns/prototype"]
  ],
  'lazy-initialization': [
    ["Lazy initialization", "https://learn.microsoft.com/en-us/dotnet/framework/performance/lazy-initialization"],
    ["Lazy<T> class", "https://learn.microsoft.com/en-us/dotnet/api/system.lazy-1"]
  ],

  /* ---------- Structural Patterns ---------- */
  'adapter': [["Adapter", "https://refactoring.guru/design-patterns/adapter"]],
  'bridge': [["Bridge", "https://refactoring.guru/design-patterns/bridge"]],
  'composite': [["Composite", "https://refactoring.guru/design-patterns/composite"]],
  'decorator': [["Decorator", "https://refactoring.guru/design-patterns/decorator"]],
  'facade': [["Facade", "https://refactoring.guru/design-patterns/facade"]],
  'flyweight': [["Flyweight", "https://refactoring.guru/design-patterns/flyweight"]],
  'proxy': [
    ["Proxy", "https://refactoring.guru/design-patterns/proxy"],
    ["DispatchProxy class", "https://learn.microsoft.com/en-us/dotnet/api/system.reflection.dispatchproxy"]
  ],

  /* ---------- Behavioral Patterns ---------- */
  'chain-of-responsibility': [["Chain of Responsibility", "https://refactoring.guru/design-patterns/chain-of-responsibility"]],
  'command': [["Command", "https://refactoring.guru/design-patterns/command"]],
  'interpreter': [["Interpreter pattern", "https://en.wikipedia.org/wiki/Interpreter_pattern"]],
  'iterator': [
    ["Iterator", "https://refactoring.guru/design-patterns/iterator"],
    ["Iterators in C#", "https://learn.microsoft.com/en-us/dotnet/csharp/iterators"]
  ],
  'mediator': [["Mediator", "https://refactoring.guru/design-patterns/mediator"]],
  'memento': [["Memento", "https://refactoring.guru/design-patterns/memento"]],
  'observer': [
    ["Observer", "https://refactoring.guru/design-patterns/observer"],
    ["Observer design pattern in .NET", "https://learn.microsoft.com/en-us/dotnet/standard/events/observer-design-pattern"]
  ],
  'state': [["State", "https://refactoring.guru/design-patterns/state"]],
  'strategy': [["Strategy", "https://refactoring.guru/design-patterns/strategy"]],
  'template-method': [["Template Method", "https://refactoring.guru/design-patterns/template-method"]],
  'visitor': [
    ["Visitor", "https://refactoring.guru/design-patterns/visitor"],
    ["ExpressionVisitor class", "https://learn.microsoft.com/en-us/dotnet/api/system.linq.expressions.expressionvisitor"]
  ],

  /* ---------- Enterprise Patterns ---------- */
  'repository': [
    ["Repository (P of EAA)", "https://martinfowler.com/eaaCatalog/repository.html"],
    ["Design the infrastructure persistence layer (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/infrastructure-persistence-layer-design"]
  ],
  'unit-of-work': [
    ["Unit of Work (P of EAA)", "https://martinfowler.com/eaaCatalog/unitOfWork.html"],
    ["Design the infrastructure persistence layer (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/infrastructure-persistence-layer-design"]
  ],
  'specification': [
    ["Specification pattern", "https://en.wikipedia.org/wiki/Specification_pattern"],
    ["Ardalis.Specification", "https://github.com/ardalis/Specification"]
  ],
  'di-pattern': [
    ["Inversion of Control containers and the Dependency Injection pattern (Martin Fowler)", "https://martinfowler.com/articles/injection.html"],
    ["Dependency injection in .NET", "https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection"]
  ],
  'service-locator': [
    ["Service Locator is an Anti-Pattern (Mark Seemann)", "https://blog.ploeh.dk/2010/02/03/ServiceLocatorisanAnti-Pattern/"],
    ["Dependency injection guidelines", "https://learn.microsoft.com/en-us/dotnet/core/extensions/dependency-injection-guidelines"]
  ],
  'null-object': [
    ["Null object pattern", "https://en.wikipedia.org/wiki/Null_object_pattern"],
    ["Introduce Null Object refactoring", "https://refactoring.guru/introduce-null-object"]
  ],
  'result-pattern': [
    ["Railway oriented programming (Scott Wlaschin)", "https://fsharpforfunandprofit.com/rop/"],
    ["Best practices for exceptions", "https://learn.microsoft.com/en-us/dotnet/standard/exceptions/best-practices-for-exceptions"]
  ],
  'pipeline-pattern': [
    ["ASP.NET Core middleware", "https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/"],
    ["Chain of Responsibility", "https://refactoring.guru/design-patterns/chain-of-responsibility"]
  ],
  'dto-data-mapper': [
    ["Data Transfer Object (P of EAA)", "https://martinfowler.com/eaaCatalog/dataTransferObject.html"],
    ["Data Mapper (P of EAA)", "https://martinfowler.com/eaaCatalog/dataMapper.html"],
    ["Active Record (P of EAA)", "https://martinfowler.com/eaaCatalog/activeRecord.html"]
  ],
  'identity-map': [
    ["Identity Map (P of EAA)", "https://martinfowler.com/eaaCatalog/identityMap.html"],
    ["Identity resolution in EF Core", "https://learn.microsoft.com/en-us/ef/core/change-tracking/identity-resolution"]
  ],
  'strongly-typed-ids': [
    ["Using strongly-typed entity IDs (Andrew Lock)", "https://andrewlock.net/series/using-strongly-typed-entity-ids-to-avoid-primitive-obsession/"],
    ["StronglyTypedId", "https://github.com/andrewlock/StronglyTypedId"],
    ["Vogen", "https://github.com/SteveDunn/Vogen"]
  ],
  'feature-flags': [
    [".NET feature management", "https://learn.microsoft.com/en-us/azure/azure-app-configuration/feature-management-dotnet-reference"],
    ["Feature Toggles (Pete Hodgson)", "https://martinfowler.com/articles/feature-toggles.html"],
    ["OpenFeature", "https://openfeature.dev/"]
  ],

  /* ---------- Architecture & DDD ---------- */
  'layered-architecture': [
    ["Common web application architectures (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures"]
  ],
  'clean-architecture': [
    ["The Clean Architecture (Robert C. Martin)", "https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html"],
    ["Common web application architectures (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/modern-web-apps-azure/common-web-application-architectures"],
    ["Clean Architecture template (Jason Taylor)", "https://github.com/jasontaylordev/CleanArchitecture"]
  ],
  'hexagonal-architecture': [
    ["Hexagonal architecture (Alistair Cockburn)", "https://alistair.cockburn.us/hexagonal-architecture/"],
    ["Hexagonal architecture", "https://en.wikipedia.org/wiki/Hexagonal_architecture_(software)"]
  ],
  'onion-architecture': [
    ["The Onion Architecture, part 1 (Jeffrey Palermo)", "https://jeffreypalermo.com/2008/07/the-onion-architecture-part-1/"]
  ],
  'vertical-slice-architecture': [
    ["Vertical Slice Architecture (Jimmy Bogard)", "https://www.jimmybogard.com/vertical-slice-architecture/"]
  ],
  'modular-monolith': [
    ["Modular Monolith with DDD (Kamil Grzybek)", "https://github.com/kgrzybek/modular-monolith-with-ddd"],
    ["Deconstructing the Monolith (Shopify Engineering)", "https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity"]
  ],
  'ddd-strategic': [
    ["Bounded Context (Martin Fowler)", "https://martinfowler.com/bliki/BoundedContext.html"],
    ["Ubiquitous Language (Martin Fowler)", "https://martinfowler.com/bliki/UbiquitousLanguage.html"],
    ["Domain analysis for microservices (Azure)", "https://learn.microsoft.com/en-us/azure/architecture/microservices/model/domain-analysis"]
  ],
  'ddd-entities-value-objects': [
    ["Implement value objects (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/implement-value-objects"],
    ["Value Object (Martin Fowler)", "https://martinfowler.com/bliki/ValueObject.html"]
  ],
  'ddd-aggregates': [
    ["DDD Aggregate (Martin Fowler)", "https://martinfowler.com/bliki/DDD_Aggregate.html"],
    ["Implement a microservice domain model with .NET", "https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/net-core-microservice-domain-model"]
  ],
  'domain-events': [
    ["Domain events: design and implementation (Microsoft)", "https://learn.microsoft.com/en-us/dotnet/architecture/microservices/microservice-ddd-cqrs-patterns/domain-events-design-implementation"],
    ["Domain Event (Martin Fowler)", "https://martinfowler.com/eaaDev/DomainEvent.html"]
  ],
  'cqrs': [
    ["CQRS pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/cqrs"],
    ["CQRS (Martin Fowler)", "https://martinfowler.com/bliki/CQRS.html"]
  ],
  'event-sourcing': [
    ["Event Sourcing pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing"],
    ["Event Sourcing (Martin Fowler)", "https://martinfowler.com/eaaDev/EventSourcing.html"],
    ["Marten", "https://martendb.io/"]
  ],
  'microservices-vs-monolith': [
    ["Microservices (Martin Fowler and James Lewis)", "https://martinfowler.com/articles/microservices.html"],
    ["Monolith First (Martin Fowler)", "https://martinfowler.com/bliki/MonolithFirst.html"],
    ["Goodbye Microservices (Segment)", "https://www.twilio.com/en-us/blog/developers/best-practices/goodbye-microservices"]
  ],

  /* ---------- Distributed Systems Patterns ---------- */
  'api-gateway': [
    ["API gateways (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/microservices/design/gateway"],
    ["API Gateway pattern (microservices.io)", "https://microservices.io/patterns/apigateway.html"]
  ],
  'backend-for-frontend': [
    ["Backends for Frontends pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/backends-for-frontends"]
  ],
  'saga': [
    ["Saga pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/saga"],
    ["Saga pattern (microservices.io)", "https://microservices.io/patterns/data/saga.html"]
  ],
  'outbox': [
    ["Transactional outbox (microservices.io)", "https://microservices.io/patterns/data/transactional-outbox.html"],
    ["Transactional Outbox pattern with Azure Cosmos DB", "https://learn.microsoft.com/en-us/azure/architecture/databases/guide/transactional-outbox-cosmos"]
  ],
  'idempotent-consumer': [
    ["Idempotent Consumer (microservices.io)", "https://microservices.io/patterns/communication-style/idempotent-consumer.html"],
    ["Idempotent requests (Stripe API)", "https://docs.stripe.com/api/idempotent_requests"]
  ],
  'circuit-breaker': [
    ["Circuit Breaker pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker"],
    ["CircuitBreaker (Martin Fowler)", "https://martinfowler.com/bliki/CircuitBreaker.html"],
    ["Polly circuit breaker strategy", "https://www.pollydocs.org/strategies/circuit-breaker"]
  ],
  'retry-backoff': [
    ["Retry pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/retry"],
    ["Timeouts, retries and backoff with jitter (AWS Builders' Library)", "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter"],
    ["Polly retry strategy", "https://www.pollydocs.org/strategies/retry"]
  ],
  'bulkhead': [
    ["Bulkhead pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead"]
  ],
  'cache-aside': [
    ["Cache-Aside pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/cache-aside"]
  ],
  'strangler-fig': [
    ["Strangler Fig pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/strangler-fig"],
    ["Strangler Fig Application (Martin Fowler)", "https://martinfowler.com/bliki/StranglerFigApplication.html"]
  ],
  'pub-sub': [
    ["Publisher-Subscriber pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/publisher-subscriber"],
    ["Competing Consumers pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/competing-consumers"]
  ],
  'service-discovery': [
    ["Service discovery in .NET", "https://learn.microsoft.com/en-us/dotnet/core/extensions/service-discovery"],
    ["Kubernetes Service", "https://kubernetes.io/docs/concepts/services-networking/service/"]
  ],
  'sidecar': [
    ["Sidecar pattern (Azure Architecture Center)", "https://learn.microsoft.com/en-us/azure/architecture/patterns/sidecar"],
    ["Dapr .NET SDK", "https://docs.dapr.io/developing-applications/sdks/dotnet/"]
  ],
  'cap-consistency': [
    ["CAP theorem", "https://en.wikipedia.org/wiki/CAP_theorem"],
    ["Consistency levels in Azure Cosmos DB", "https://learn.microsoft.com/en-us/azure/cosmos-db/consistency-levels"]
  ]
};
