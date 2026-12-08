DN.track({
  id: 'csharp-advanced',
  title: 'Advanced C# & Runtime',
  ns: 'CSharp.Advanced',
  stage: 'Language mastery',
  blurb: 'Spans, ref structs, pooling, generic math, source generators, expression trees, interop, SIMD and Native AOT. This is the toolkit behind high-performance .NET libraries.',
  topics: [
    {
      id: 'span-memory',
      title: 'Span<T> and Memory<T>',
      level: 3,
      tags: ['span', 'memory', 'zero-copy', 'performance'],
      summary: '`Span<T>` is a type-safe view over contiguous memory (an array, a stack buffer, native memory) that slices without copying. `Memory<T>` is its heap-storable cousin for async code.',
      points: [
        '`Span<T>` is a `ref struct`: it lives only on the stack, cannot be boxed, stored in fields of classes, or captured across `await`.',
        'Slicing (`span[2..5]`, `span.Slice(2, 3)`) creates a new view over the same memory: no allocation.',
        '`ReadOnlySpan<char>` lets you parse strings without `Substring` allocations; most parsing APIs accept spans.',
        '`stackalloc` allocates a small buffer on the stack and returns a span.',
        'Use `Memory<T>` or `ReadOnlyMemory<T>` when the buffer must survive an `await` or be stored in a field; call `.Span` to work on it.'
      ],
      code: [{ src: c`
// Parse "2026-12-07" with no substring allocations
static DateOnly ParseDate(ReadOnlySpan<char> text)
{
    int year  = int.Parse(text[..4]);
    int month = int.Parse(text.Slice(5, 2));
    int day   = int.Parse(text[8..]);
    return new DateOnly(year, month, day);
}

// Stack buffer for small temporary data
Span<byte> buffer = stackalloc byte[16];
Random.Shared.NextBytes(buffer);
string hex = Convert.ToHexString(buffer);

// Count words without Split()
static int CountWords(ReadOnlySpan<char> text)
{
    int count = 0;
    foreach (var range in text.Split(' '))           // .NET 9 span Split, no allocations
        if (!text[range].IsWhiteSpace()) count++;
    return count;
}

// Memory<T> survives await
async Task<int> ReadAsync(Stream s, Memory<byte> dest) => await s.ReadAsync(dest);
` }],
      warn: 'Keep `stackalloc` sizes small and bounded (a few hundred bytes to a few KB). Large or user-controlled sizes can overflow the stack; fall back to `ArrayPool` above a threshold.',
      qa: [
        ['Why can a Span<T> not be used across an await?', 'It is a ref struct that may point at stack memory, and the async state machine stores locals on the heap, so the compiler forbids it. Use Memory<T> instead.'],
        ['What does slicing a span allocate?', 'Nothing. A slice is a new span struct pointing into the same memory with a different start and length.']
      ],
      related: ['ref-structs', 'array-pool-object-pool', 'string-performance']
    },
    {
      id: 'ref-structs',
      title: 'ref structs, ref returns and scoped',
      level: 3,
      tags: ['ref struct', 'ref', 'scoped'],
      summary: 'C# can pass and return references to storage instead of copies. `ref struct` types are restricted to the stack so they can safely hold such references.',
      points: [
        '`ref` returns and `ref` locals let callers modify an element in place: `ref var slot = ref array[i];`.',
        '`ref struct` types cannot be boxed or become class fields. C# 13 allows them in async methods and iterators as long as they do not cross an `await` or `yield`, and as generic arguments with `allows ref struct`.',
        '`ref` fields (C# 11) let a `ref struct` store a reference, which is how `Span<T>` is now written in C#.',
        '`scoped` tells the compiler a ref parameter or local will not escape the method, which unlocks safe stack usage.',
        '`CollectionsMarshal.GetValueRefOrAddDefault` returns a `ref` to a dictionary value for in-place updates.'
      ],
      code: [{ src: c`
static ref int FindMax(int[] values)
{
    int index = 0;
    for (int i = 1; i < values.Length; i++)
        if (values[i] > values[index]) index = i;
    return ref values[index];                 // reference to the element
}

int[] scores = [3, 9, 4];
ref int max = ref FindMax(scores);
max = 0;                                       // modifies scores[1]
Console.WriteLine(string.Join(",", scores));   // 3,0,4

// Update a dictionary value in place: one hash lookup
var counts = new Dictionary<string, int>();
foreach (var word in words)
{
    ref int count = ref CollectionsMarshal.GetValueRefOrAddDefault(counts, word, out _);
    count++;
}

public ref struct Tokenizer(ReadOnlySpan<char> text)
{
    private ReadOnlySpan<char> _rest = text;

    public bool TryNext(out ReadOnlySpan<char> token)
    {
        _rest = _rest.TrimStart();
        if (_rest.IsEmpty) { token = default; return false; }
        int end = _rest.IndexOf(' ');
        token = end < 0 ? _rest : _rest[..end];
        _rest = end < 0 ? default : _rest[end..];
        return true;
    }
}
` }],
      qa: [['Why does CollectionsMarshal.GetValueRefOrAddDefault speed up counting?', 'It hashes the key once and returns a reference to the value slot, so you read and write without a separate TryGetValue and indexer set.']],
      related: ['span-memory', 'struct-performance']
    },
    {
      id: 'boxing-allocations',
      title: 'Boxing and hidden allocations',
      level: 3,
      tags: ['boxing', 'allocations', 'gc'],
      summary: 'Boxing copies a value type into a new heap object when it is treated as `object` or an interface. It is invisible in source code, so learn where it hides.',
      points: [
        'Common sources: `object` parameters, non-generic collections (`ArrayList`), calling an interface method on a struct through the interface type, and `string.Format` with value types.',
        'Generic constraints (`where T : IComparable<T>`) let the JIT call struct methods without boxing.',
        'Other hidden allocations: closures capturing variables, LINQ over arrays in hot loops, `params` arrays, iterator and async state machines, string concatenation.',
        'Interpolated strings use handlers since C# 10 and do not box values the way `string.Format` did.',
        'Find allocations with BenchmarkDotNet `[MemoryDiagnoser]` or the allocation tracking in dotnet-trace and Visual Studio.'
      ],
      code: [{ src: c`
int n = 42;
object o = n;                     // box: heap allocation
int back = (int)o;                // unbox: type check + copy

IComparable boxedCmp = n;         // boxing through an interface
bool viaGeneric = IsPositive(n);  // no boxing: constrained generic call

static bool IsPositive<T>(T value) where T : INumber<T> => value > T.Zero;

// Closure allocation in a hot path
int limit = 10;
var filtered = items.Where(x => x > limit);    // allocates a closure + delegate

// Static lambda: no capture, delegate is cached
var evens = items.Where(static x => x % 2 == 0);
` }],
      qa: [['How do generic constraints avoid boxing?', 'The JIT compiles a specialised version for each value type and calls the struct method directly (a constrained call), instead of converting the struct to an interface reference.']],
      related: ['value-vs-reference', 'performance-mindset', 'benchmarking']
    },
    {
      id: 'struct-performance',
      title: 'readonly structs and in parameters',
      level: 3,
      tags: ['struct', 'readonly', 'in', 'defensive copy'],
      summary: 'Structs are copied on every assignment and pass. `readonly struct` and `in` parameters reduce copies, but only if you avoid the defensive copies the compiler adds to protect mutable structs.',
      points: [
        'Passing a large struct with `in` passes a read-only reference instead of a copy.',
        'If the struct is not `readonly`, calling a method on an `in` parameter or `readonly` field makes a hidden **defensive copy** in case the method mutates it.',
        'Mark the struct `readonly`, or individual members `readonly`, to remove those copies.',
        'Keep structs small (around 16 bytes or less) unless measurements say otherwise.',
        '`[StructLayout(LayoutKind.Sequential)]` and `[InlineArray(N)]` (C# 12) control memory layout for interop and fixed-size buffers.'
      ],
      code: [{ src: c`
public readonly struct Vector3(double x, double y, double z)
{
    public double X { get; } = x;
    public double Y { get; } = y;
    public double Z { get; } = z;
    public double Length() => Math.Sqrt(X * X + Y * Y + Z * Z);
}

static double Distance(in Vector3 a, in Vector3 b)   // no copies, no defensive copies
{
    var dx = a.X - b.X; var dy = a.Y - b.Y; var dz = a.Z - b.Z;
    return Math.Sqrt(dx * dx + dy * dy + dz * dz);
}

[InlineArray(8)]
public struct Buffer8<T>
{
    private T _element0;                              // compiler repeats it 8 times
}

var buf = new Buffer8<int>();
buf[0] = 1;
Span<int> span = buf;                                 // inline arrays convert to spans
` }],
      qa: [['What is a defensive copy?', 'A hidden copy the compiler makes when you call a member on a readonly reference to a non-readonly struct, because the member might mutate it.']],
      related: ['value-vs-reference', 'ref-structs', 'structs-records']
    },
    {
      id: 'array-pool-object-pool',
      title: 'ArrayPool and object pooling',
      level: 3,
      tags: ['pooling', 'arraypool', 'objectpool'],
      summary: 'Pools hand out reusable buffers or objects so hot paths do not allocate on every call. `ArrayPool<T>.Shared` is the standard choice for temporary arrays.',
      points: [
        '`Rent(minLength)` may return a larger array; use only the length you asked for.',
        'Always `Return` in a `finally` block. Never use the array after returning it.',
        'Pass `clearArray: true` when the buffer held sensitive data.',
        '`ObjectPool<T>` (Microsoft.Extensions.ObjectPool) pools expensive objects such as `StringBuilder`.',
        '`RecyclableMemoryStream` (Microsoft.IO) replaces `MemoryStream` in high-throughput IO.'
      ],
      code: [{ src: c`
static string ToBase64(Stream input, int length)
{
    byte[] buffer = ArrayPool<byte>.Shared.Rent(length);
    try
    {
        int read = input.ReadAtLeast(buffer.AsSpan(0, length), length);
        return Convert.ToBase64String(buffer, 0, read);
    }
    finally
    {
        ArrayPool<byte>.Shared.Return(buffer, clearArray: true);
    }
}

// Stack for small sizes, pool for large ones
const int StackLimit = 256;
byte[]? rented = null;
Span<byte> scratch = size <= StackLimit
    ? stackalloc byte[StackLimit]
    : (rented = ArrayPool<byte>.Shared.Rent(size));
try { Fill(scratch[..size]); }
finally { if (rented is not null) ArrayPool<byte>.Shared.Return(rented); }

// Pooled StringBuilder
var pool = new DefaultObjectPoolProvider().CreateStringBuilderPool();
var sb = pool.Get();
try { sb.Append("pooled"); Console.WriteLine(sb); }
finally { pool.Return(sb); }
` }],
      warn: 'Pooling adds complexity and use-after-return bugs. Only pool when a profiler shows allocations in that path matter.',
      qa: [['Why must you only use the requested length of a rented array?', 'Rent may return a larger array (pools use size buckets), and the extra elements may contain stale data from previous users.']],
      related: ['span-memory', 'garbage-collector', 'flyweight']
    },
    {
      id: 'generic-math',
      title: 'Generic math',
      level: 3,
      tags: ['inumber', 'static abstract', 'generics'],
      summary: 'Since .NET 7, numeric types implement interfaces such as `INumber<T>` with **static abstract** members, so you can write one algorithm that works for `int`, `double`, `decimal` and your own types.',
      points: [
        '`INumber<T>` covers arithmetic and comparison; narrower ones include `IAdditionOperators<,,>` and `IFloatingPoint<T>`.',
        'Static members are called on the type parameter: `T.Zero`, `T.One`, `T.CreateChecked(x)`.',
        'The JIT specialises the code per value type, so it is as fast as hand-written overloads.',
        'Your own interfaces can declare `static abstract` members, for example a `static abstract T Parse(string s)` factory.'
      ],
      code: [{ src: c`
static T Sum<T>(ReadOnlySpan<T> values) where T : INumber<T>
{
    T total = T.Zero;
    foreach (var v in values) total += v;
    return total;
}

static T Average<T>(ReadOnlySpan<T> values) where T : INumber<T> =>
    values.IsEmpty ? T.Zero : Sum(values) / T.CreateChecked(values.Length);

Console.WriteLine(Sum<int>([1, 2, 3]));             // 6
Console.WriteLine(Average<double>([1.5, 2.5]));     // 2
Console.WriteLine(Average<decimal>([10m, 20m]));    // 15

// Static abstract members in your own interfaces: strongly typed ids that parse themselves
public interface IEntityId<TSelf> where TSelf : IEntityId<TSelf>
{
    static abstract string Prefix { get; }
    static abstract TSelf From(Guid value);
}

public readonly record struct OrderId(Guid Value) : IEntityId<OrderId>
{
    public static string Prefix => "ord";
    public static OrderId From(Guid value) => new(value);
}

static TId ParseId<TId>(string text) where TId : IEntityId<TId> =>
    text.StartsWith(TId.Prefix + "_")
        ? TId.From(Guid.Parse(text.AsSpan(TId.Prefix.Length + 1)))
        : throw new FormatException($"Expected an id starting with '{TId.Prefix}_'");

OrderId id = ParseId<OrderId>("ord_3f2504e0-4f89-11d3-9a0c-0305e82c3301");
` }],
      qa: [['What enables generic math in C#?', 'Static abstract interface members (C# 11), which let interfaces like INumber<T> require operators and static properties such as T.Zero.']],
      related: ['generics', 'interfaces', 'operator-overloading']
    },
    {
      id: 'source-generators',
      title: 'Source generators',
      level: 4,
      tags: ['roslyn', 'codegen', 'compile time'],
      summary: 'A source generator is a Roslyn component that inspects your code during compilation and adds new C# files. It replaces run-time reflection with compile-time code, which is faster and works with Native AOT.',
      points: [
        'Write generators with `IIncrementalGenerator` so they only redo work when relevant syntax changes.',
        'They can add code but never modify yours; `partial` classes and methods are the hook.',
        'Built-in examples: `System.Text.Json` serialization context, `[GeneratedRegex]`, `[LoggerMessage]`, `[LibraryImport]`, configuration binding and Minimal API request delegates.',
        'Target `netstandard2.0`. Inside a solution, reference the generator project with `OutputItemType="Analyzer"`; to ship it on NuGet, pack the DLL into `analyzers/dotnet/cs` so consumers use a plain `PackageReference`.',
        'Inspect output with `<EmitCompilerGeneratedFiles>true</EmitCompilerGeneratedFiles>` or in the IDE under Dependencies, Analyzers.'
      ],
      code: [{ name: 'ToStringGenerator.cs', src: c`
[Generator]
public sealed class AutoToStringGenerator : IIncrementalGenerator
{
    public void Initialize(IncrementalGeneratorInitializationContext context)
    {
        var classes = context.SyntaxProvider.ForAttributeWithMetadataName(
            "Demo.AutoToStringAttribute",
            predicate: static (node, _) => node is ClassDeclarationSyntax,
            transform: static (ctx, _) =>
            {
                var symbol = (INamedTypeSymbol)ctx.TargetSymbol;
                var props = symbol.GetMembers().OfType<IPropertySymbol>().Select(p => p.Name).ToArray();
                return (Ns: symbol.ContainingNamespace.ToDisplayString(), Name: symbol.Name, Props: props);
            });

        context.RegisterSourceOutput(classes, static (spc, c) =>
        {
            var body = string.Join(", ", c.Props.Select(p => $"{p} = {{{p}}}"));
            spc.AddSource($"{c.Name}.ToString.g.cs", $$"""
                namespace {{c.Ns}};
                partial class {{c.Name}}
                {
                    public override string ToString() => $"{{c.Name}}({{body}})";
                }
                """);
        });
    }
}
` }, { name: 'Usage.cs', src: c`
[AutoToString]
public partial class Customer
{
    public string Name { get; set; } = "";
    public int Age { get; set; }
}

// Generated at compile time:
// public override string ToString() => $"Customer(Name = {Name}, Age = {Age})";
` }],
      qa: [['Why do modern .NET libraries prefer source generators over reflection?', 'Generated code runs at full speed with no startup reflection cost, is visible and debuggable, and is compatible with trimming and Native AOT.']],
      related: ['attributes-reflection', 'native-aot-trimming', 'system-text-json']
    },
    {
      id: 'expression-trees',
      title: 'Expression trees',
      level: 3,
      tags: ['expressions', 'linq', 'metaprogramming'],
      summary: 'An expression tree represents code as data: `Expression<Func<T, bool>>` can be inspected, transformed, translated to SQL, or compiled to a delegate at run time.',
      points: [
        'Assigning a lambda to `Expression<TDelegate>` makes the compiler build a tree instead of IL.',
        'LINQ providers (EF Core, MongoDB) walk the tree to generate queries.',
        '`ExpressionVisitor` rewrites trees, for example to combine filters.',
        '`expr.Compile()` generates a delegate. Cache it; compiling is expensive.',
        'Expression trees cannot express everything (no statements in lambda form, no `async`).'
      ],
      code: [{ src: c`
Expression<Func<Product, bool>> cheap = p => p.Price < 20;
Expression<Func<Product, bool>> inStock = p => p.Stock > 0;

// Combine two filters into p => p.Price < 20 && p.Stock > 0
var param = Expression.Parameter(typeof(Product), "p");
var body = Expression.AndAlso(
    Expression.Invoke(cheap, param),
    Expression.Invoke(inStock, param));
var both = Expression.Lambda<Func<Product, bool>>(body, param);

var results = db.Products.Where(both);          // translated to SQL
Func<Product, bool> compiled = both.Compile();  // or run in memory

// Build a fast property getter once, instead of reflection on every call
static Func<T, object?> Getter<T>(string property)
{
    var obj = Expression.Parameter(typeof(T));
    var access = Expression.Convert(Expression.Property(obj, property), typeof(object));
    return Expression.Lambda<Func<T, object?>>(access, obj).Compile();
}
` }],
      tip: 'EF Core does not translate `Expression.Invoke` in every case. For production filter composition, the LinqKit library or a parameter-replacing `ExpressionVisitor` is more reliable.',
      qa: [['What is the difference between Func<T,bool> and Expression<Func<T,bool>>?', 'Func is compiled code you can only run. Expression is a data structure describing the code, which can be inspected, translated (to SQL) or compiled later.']],
      related: ['ienumerable-iqueryable', 'specification', 'interpreter']
    },
    {
      id: 'dynamic-dlr',
      title: 'dynamic and the DLR',
      level: 3,
      tags: ['dynamic', 'dlr', 'late binding'],
      summary: '`dynamic` turns off compile-time type checking for an expression. Member lookups happen at run time through the Dynamic Language Runtime, with call-site caching.',
      points: [
        'Useful for COM interop, dynamic languages (IronPython) and some JSON or templating scenarios.',
        'Errors that the compiler would catch become `RuntimeBinderException` at run time.',
        '`ExpandoObject` lets you add members at run time; `DynamicObject` lets you control binding.',
        'Prefer strong types, `JsonNode` or `JsonElement` for JSON. `dynamic` is slower and not AOT-friendly.'
      ],
      code: [{ src: c`
dynamic bag = new ExpandoObject();
bag.Name = "Ana";
bag.Greet = (Func<string>)(() => $"Hi {bag.Name}");
Console.WriteLine(bag.Greet());

dynamic value = 10;
value = value + 5;          // resolved at run time
// value.Fly();             // compiles, throws RuntimeBinderException

// Strongly typed alternative for JSON
var node = JsonNode.Parse("""{"user":{"name":"Ana"}}""")!;
string? name = node["user"]?["name"]?.GetValue<string>();
` }],
      qa: [['What happens when you call a missing method on a dynamic variable?', 'It compiles, then throws RuntimeBinderException when the call is executed.']],
      related: ['attributes-reflection', 'system-text-json']
    },
    {
      id: 'unsafe-code',
      title: 'Unsafe code and pointers',
      level: 4,
      tags: ['unsafe', 'pointers', 'fixed', 'memorymarshal'],
      summary: 'Inside an `unsafe` block C# supports raw pointers, pointer arithmetic and `fixed` pinning. Modern code rarely needs it thanks to spans, `MemoryMarshal` and `Unsafe`.',
      points: [
        'Enable with `<AllowUnsafeBlocks>true</AllowUnsafeBlocks>`.',
        '`fixed` pins a managed object so the GC will not move it while you hold a pointer.',
        '`MemoryMarshal.Cast<TFrom, TTo>` reinterprets a span (bytes to ints) without copying or pointers.',
        '`Unsafe.As`, `Unsafe.Add` and `MemoryMarshal.GetReference` skip bounds checks; they are unsafe in effect even though they do not need the keyword.',
        'Bugs here cause memory corruption, not exceptions. Benchmark first and keep unsafe regions tiny.'
      ],
      code: [{ src: c`
static unsafe int SumUnsafe(int[] values)
{
    int total = 0;
    fixed (int* p = values)                    // pin while we hold the pointer
    {
        for (int* cur = p, end = p + values.Length; cur < end; cur++)
            total += *cur;
    }
    return total;
}

// Same result with spans, no unsafe keyword
ReadOnlySpan<byte> bytes = [1, 0, 0, 0, 2, 0, 0, 0];
ReadOnlySpan<int> ints = MemoryMarshal.Cast<byte, int>(bytes);   // [1, 2] on little-endian
int first = BinaryPrimitives.ReadInt32LittleEndian(bytes);       // endian-safe
` }],
      qa: [['What does the fixed statement do?', 'It pins a managed object for the duration of the block so the garbage collector cannot move it while you use a raw pointer to it.']],
      related: ['span-memory', 'interop-pinvoke']
    },
    {
      id: 'interop-pinvoke',
      title: 'Native interop (P/Invoke)',
      level: 4,
      tags: ['pinvoke', 'libraryimport', 'native'],
      summary: 'Platform Invoke calls functions in native libraries (C APIs, OS APIs). Prefer the source-generated `[LibraryImport]` over `[DllImport]`: marshalling code is generated at compile time and works with Native AOT.',
      points: [
        'Declare a `static partial` method with `[LibraryImport("libname")]`.',
        'Blittable types (int, double, pointers, structs of those) cross the boundary without conversion.',
        'Strings need an encoding: `StringMarshalling = StringMarshalling.Utf8` or `Utf16`.',
        'Wrap native handles in `SafeHandle` subclasses so they are always released.',
        '`NativeLibrary.SetDllImportResolver` customises how libraries are located per platform.'
      ],
      code: [{ src: c`
internal static partial class Native
{
    // libc on Linux/macOS
    [LibraryImport("libc", EntryPoint = "getpid")]
    internal static partial int GetPid();

    // Windows user32
    [LibraryImport("user32.dll", EntryPoint = "MessageBoxW", StringMarshalling = StringMarshalling.Utf16)]
    internal static partial int MessageBox(nint hWnd, string text, string caption, uint type);
}

if (OperatingSystem.IsWindows())
    Native.MessageBox(0, "Hello from C#", "Interop", 0);
else
    Console.WriteLine($"PID: {Native.GetPid()}");
` }],
      qa: [['Why prefer LibraryImport over DllImport?', 'LibraryImport generates the marshalling code at compile time, so it is faster, debuggable and compatible with Native AOT, while DllImport relies on run-time marshalling stubs.']],
      related: ['unsafe-code', 'native-aot-trimming', 'source-generators']
    },
    {
      id: 'native-aot-trimming',
      title: 'Native AOT and trimming',
      level: 3,
      tags: ['aot', 'trimming', 'startup'],
      summary: 'Native AOT publishes a single native executable with no JIT, giving millisecond startup and small memory, ideal for CLIs, serverless and containers. The trade-off: code must be statically analysable.',
      points: [
        'Enable with `<PublishAot>true</PublishAot>`, then `dotnet publish -r linux-x64 -c Release`.',
        'Trimming removes unused code. Reflection over types not referenced statically can break; the build emits warnings (IL2xxx, IL3xxx) for risky code.',
        'Use source-generated `System.Text.Json` contexts, `CreateSlimBuilder` for ASP.NET Core, and avoid `Assembly.Load` and `Reflection.Emit`.',
        'Mark libraries with `<IsAotCompatible>true</IsAotCompatible>` to get analyzers that flag problems early.',
        'Not yet supported for every workload: ASP.NET Core MVC and Blazor Server are not AOT-compatible; Minimal APIs and gRPC are.'
      ],
      code: [{ name: 'Program.cs', src: c`
var builder = WebApplication.CreateSlimBuilder(args);
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJson.Default));

var app = builder.Build();
app.MapGet("/todos/{id:int}", (int id) => new Todo(id, "Write docs", false));
app.Run();

public record Todo(int Id, string Title, bool Done);

[JsonSerializable(typeof(Todo))]
internal partial class AppJson : JsonSerializerContext { }
` }, { name: 'Terminal', lang: 'sh', src: c`
dotnet publish -c Release -r linux-x64 -p:PublishAot=true
ls -lh bin/Release/net10.0/linux-x64/publish/
` }],
      qa: [['What kinds of code commonly break under trimming?', 'Code that discovers types or members by name via reflection, dynamic assembly loading, and runtime code generation, because the trimmer cannot see those uses statically.']],
      related: ['compilation-pipeline', 'source-generators', 'system-text-json', 'publishing']
    },
    {
      id: 'simd-vectors',
      title: 'SIMD and hardware intrinsics',
      level: 4,
      tags: ['simd', 'vector', 'intrinsics', 'performance'],
      summary: 'SIMD instructions process several values in one CPU instruction. .NET exposes them portably through `Vector<T>`, `Vector128/256/512<T>`, and directly through hardware intrinsics.',
      points: [
        'Many BCL methods (`IndexOf`, `Sum`, `SequenceEqual`, `Max` on spans) are already vectorised. Use them before writing your own.',
        '`Vector128<T>` and friends work across x64 and Arm64; check `Vector128.IsHardwareAccelerated`.',
        'Process the bulk in vector-sized chunks, then handle the remainder with a scalar loop.',
        '`TensorPrimitives` (System.Numerics.Tensors) offers vectorised math such as dot products and cosine similarity for AI workloads.'
      ],
      code: [{ src: c`
static int SumVectorized(ReadOnlySpan<int> values)
{
    int i = 0;
    var acc = Vector256<int>.Zero;

    if (Vector256.IsHardwareAccelerated)
    {
        for (; i <= values.Length - Vector256<int>.Count; i += Vector256<int>.Count)
            acc += Vector256.Create(values.Slice(i, Vector256<int>.Count));
    }

    int total = Vector256.Sum(acc);
    for (; i < values.Length; i++) total += values[i];   // remainder
    return total;
}

float similarity = TensorPrimitives.CosineSimilarity(embeddingA, embeddingB);
` }],
      qa: [['Why do SIMD loops need a remainder loop?', 'Vectors process a fixed number of elements at a time; when the length is not a multiple of that width, the leftover elements are handled one by one.']],
      related: ['performance-mindset', 'benchmarking']
    },
    {
      id: 'assembly-load-context',
      title: 'AssemblyLoadContext and plugins',
      level: 4,
      tags: ['plugins', 'assemblies', 'loading'],
      summary: '`AssemblyLoadContext` isolates groups of assemblies, so plugins can load their own dependency versions and, with a collectible context, be unloaded at run time.',
      points: [
        'Share contract interfaces from the host; load plugin implementations into their own context.',
        '`AssemblyDependencyResolver` reads the plugin `.deps.json` to resolve its dependencies.',
        'Collectible contexts (`isCollectible: true`) can be unloaded once nothing references their types.',
        'Not compatible with Native AOT. For simpler extensibility, consider scripting or out-of-process plugins.'
      ],
      code: [{ src: c`
public sealed class PluginLoadContext(string pluginPath) : AssemblyLoadContext(isCollectible: true)
{
    private readonly AssemblyDependencyResolver _resolver = new(pluginPath);

    protected override Assembly? Load(AssemblyName name)
    {
        // Let the host provide shared contracts
        if (name.Name == "Plugin.Contracts") return null;
        var path = _resolver.ResolveAssemblyToPath(name);
        return path is null ? null : LoadFromAssemblyPath(path);
    }
}

var ctx = new PluginLoadContext(path);
var asm = ctx.LoadFromAssemblyPath(path);
var plugins = asm.GetTypes()
    .Where(t => typeof(IPlugin).IsAssignableFrom(t) && !t.IsAbstract)
    .Select(t => (IPlugin)Activator.CreateInstance(t)!);
foreach (var p in plugins) p.Run();
ctx.Unload();
` }],
      qa: [['Why return null from Load for the shared contracts assembly?', 'It makes the runtime fall back to the default context, so host and plugin share the same interface types. Otherwise the plugin type would not be assignable to the host interface.']],
      related: ['attributes-reflection', 'modular-monolith']
    }
  ]
});
