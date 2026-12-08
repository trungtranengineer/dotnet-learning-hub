DN.track({
  id: 'async',
  title: 'Async & Concurrency',
  ns: 'Async',
  stage: 'Building applications',
  blurb: 'Tasks, async and await, cancellation, parallel loops, locks, channels and the pitfalls that cause deadlocks and thread-pool starvation.',
  topics: [
    {
      id: 'threads-threadpool',
      title: 'Threads and the thread pool',
      level: 2,
      tags: ['threads', 'threadpool', 'concurrency'],
      summary: 'A thread is an OS unit of execution with its own stack (about 1 MB). The thread pool keeps a set of worker threads and reuses them for short work items, which is what `Task.Run`, timers and ASP.NET Core requests use.',
      points: [
        '**Concurrency** is dealing with many things at once (often waiting on IO); **parallelism** is doing many things at the same time on several cores.',
        'Creating threads is expensive; the pool injects new threads slowly when all are busy, so blocking pool threads causes **starvation**.',
        'IO-bound work (HTTP, DB, files) should be async and use no thread while waiting.',
        'CPU-bound work can be offloaded with `Task.Run` or parallel loops.',
        'Dedicated `Thread` objects only make sense for long-running loops with special needs (priority, STA for COM).'
      ],
      code: [{ src: c`
Console.WriteLine($"Cores: {Environment.ProcessorCount}");
ThreadPool.GetMinThreads(out int worker, out int io);
Console.WriteLine($"Min pool threads: {worker} worker, {io} IO");

// CPU-bound: offload to the pool
int primes = await Task.Run(() => CountPrimes(5_000_000));

// IO-bound: no thread is blocked while waiting
string html = await httpClient.GetStringAsync("https://example.com");

// Rare: a dedicated long-running thread
var t = new Thread(() => ListenLoop()) { IsBackground = true, Name = "listener" };
t.Start();
` }],
      qa: [['What is thread-pool starvation?', 'All pool threads are blocked (often by sync-over-async code), so queued work waits while the pool slowly adds threads, making latency spike.']],
      related: ['tasks', 'async-pitfalls', 'parallelism']
    },
    {
      id: 'tasks',
      title: 'Tasks',
      level: 2,
      tags: ['task', 'whenall', 'tpl'],
      summary: 'A `Task` represents an operation that will complete in the future; `Task<T>` also carries a result. Tasks compose: wait for all, the first, or each as it finishes.',
      points: [
        '`Task.WhenAll` runs operations concurrently and completes when all are done; exceptions are aggregated.',
        '`Task.WhenAny` completes with the first finished task, useful for timeouts and racing replicas.',
        '`Task.WhenEach` (.NET 9) lets you `await foreach` over tasks in completion order.',
        '`Task.CompletedTask` and `Task.FromResult(value)` return already-completed tasks with no scheduling. `CompletedTask` is a cached instance; `FromResult` allocates a new task for most values, which is what `ValueTask` avoids.',
        'Never use `task.Result` or `task.Wait()` on incomplete tasks in app code; `await` instead.'
      ],
      code: [{ src: c`
// Concurrent IO: total time is the slowest call, not the sum
Task<User> userTask = users.GetAsync(id, ct);
Task<IReadOnlyList<Order>> ordersTask = orders.ForUserAsync(id, ct);
await Task.WhenAll(userTask, ordersTask);
var dashboard = new Dashboard(userTask.Result, ordersTask.Result);   // safe: already completed

// Process results as they arrive (.NET 9)
var downloads = urls.Select(u => http.GetStringAsync(u, ct));
await foreach (Task<string> done in Task.WhenEach(downloads))
    Console.WriteLine((await done).Length);

// First response wins
var fastest = await Task.WhenAny(QueryReplicaA(ct), QueryReplicaB(ct));
var result = await fastest;
` }],
      qa: [['Is it safe to read task.Result after await Task.WhenAll?', 'Yes. Every task has completed by then, so Result returns immediately without blocking.']],
      related: ['async-await', 'cancellation', 'parallelism']
    },
    {
      id: 'async-await',
      title: 'How async and await work',
      level: 2,
      tags: ['async', 'await', 'state machine'],
      summary: '`async` makes the compiler rewrite a method into a state machine. At each `await` on an incomplete task, the method returns to its caller and resumes later from the same point when the task completes.',
      points: [
        'An async method runs synchronously until the first `await` that is not already complete.',
        'No thread waits during the await; a callback resumes the method when the IO completes.',
        'Exceptions are stored in the returned task and rethrown at the `await`.',
        'Async is viral: once a call is async, its callers should be async too ("async all the way").',
        'Return `Task` or `Task<T>` (or `ValueTask`); `async void` is only for event handlers.'
      ],
      code: [{ src: c`
public async Task<decimal> GetCartTotalAsync(Guid cartId, CancellationToken ct)
{
    var cart = await _carts.FindAsync(cartId, ct);         // may suspend here
    if (cart is null) throw new KeyNotFoundException($"Cart {cartId}");

    var prices = await _pricing.GetPricesAsync(cart.Skus, ct);   // and here
    return cart.Lines.Sum(l => prices[l.Sku] * l.Quantity);
}

// What the compiler roughly generates:
// struct StateMachine : IAsyncStateMachine
// {
//     int state; AsyncTaskMethodBuilder<decimal> builder; TaskAwaiter<Cart?> awaiter1; ...
//     void MoveNext()
//     {
//         if (state == 0) goto resume1;
//         awaiter1 = _carts.FindAsync(cartId, ct).GetAwaiter();
//         if (!awaiter1.IsCompleted) { state = 0; builder.AwaitUnsafeOnCompleted(ref awaiter1, ref this); return; }
//         resume1: var cart = awaiter1.GetResult();
//         ...
//     }
// }
` }],
      qa: [
        ['Does await block the current thread?', 'No. If the task is incomplete, the method returns to its caller and the thread is free; the rest of the method runs as a continuation when the task completes.'],
        ['Where does an exception thrown inside an async Task method go?', 'It is captured in the returned Task and rethrown when the caller awaits it.']
      ],
      related: ['tasks', 'configureawait', 'async-pitfalls']
    },
    {
      id: 'cancellation',
      title: 'Cancellation tokens',
      level: 2,
      tags: ['cancellationtoken', 'timeouts'],
      summary: 'Cancellation in .NET is cooperative: a `CancellationTokenSource` signals, and code that receives the `CancellationToken` checks it or passes it to APIs that do.',
      points: [
        'Accept `CancellationToken ct = default` as the last parameter of async methods and pass it all the way down.',
        'ASP.NET Core gives you `HttpContext.RequestAborted` (or a `CancellationToken` parameter) that fires when the client disconnects.',
        '`cts.CancelAfter(TimeSpan)` or `new CancellationTokenSource(timeout)` implements timeouts.',
        '`CancellationTokenSource.CreateLinkedTokenSource(a, b)` cancels when either source does.',
        'Cancelled operations throw `OperationCanceledException`; treat it as a normal outcome, not an error to log loudly.'
      ],
      code: [{ src: c`
app.MapGet("/report", async (ReportService reports, CancellationToken ct) =>
    await reports.BuildAsync(ct));          // ct fires if the client disconnects

public async Task<Report> BuildAsync(CancellationToken ct)
{
    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
    timeout.CancelAfter(TimeSpan.FromSeconds(30));

    var rows = new List<Row>();
    await foreach (var row in _db.StreamRowsAsync(timeout.Token))
    {
        timeout.Token.ThrowIfCancellationRequested();
        rows.Add(Transform(row));            // CPU work between checks
    }
    return new Report(rows);
}

try { await BuildAsync(ct); }
catch (OperationCanceledException) when (ct.IsCancellationRequested)
{
    // caller cancelled: expected, nothing to report
}
` }],
      qa: [['Why is cancellation called cooperative in .NET?', 'Signalling a token does not stop any code by force. The running code must observe the token and stop itself, usually by throwing OperationCanceledException.']],
      related: ['async-await', 'background-services', 'timers']
    },
    {
      id: 'configureawait',
      title: 'SynchronizationContext and ConfigureAwait',
      level: 3,
      tags: ['configureawait', 'synchronizationcontext', 'ui'],
      summary: 'By default, `await` resumes on the captured `SynchronizationContext` (the UI thread in WPF, WinForms and MAUI). `ConfigureAwait(false)` resumes on any thread-pool thread instead.',
      points: [
        'ASP.NET Core has no SynchronizationContext, so `ConfigureAwait(false)` makes no difference in app code there.',
        'In **libraries**, use `ConfigureAwait(false)` everywhere: you do not know who calls you, and it avoids deadlocks with blocking callers on UI frameworks.',
        'In **UI code**, do not use it before touching UI controls; you must be back on the UI thread.',
        '.NET 8 added `ConfigureAwaitOptions`, for example `SuppressThrowing` to await completion without throwing. It works only on a non-generic `Task`: on a `Task<T>` it throws `ArgumentOutOfRangeException` (analyzer CA2261).',
        'Classic deadlock: UI thread calls `.Result`, the awaited continuation needs the UI thread, which is blocked.'
      ],
      code: [{ src: c`
// Library code: does not need the caller's context
public async Task<byte[]> DownloadAsync(Uri uri, CancellationToken ct)
{
    using var response = await _http.GetAsync(uri, ct).ConfigureAwait(false);
    response.EnsureSuccessStatusCode();
    return await response.Content.ReadAsByteArrayAsync(ct).ConfigureAwait(false);
}

// UI code (WPF): must resume on the UI thread to update controls
private async void OnRefreshClick(object sender, RoutedEventArgs e)
{
    StatusText.Text = "Loading...";
    var data = await _service.LoadAsync();      // resumes on UI thread
    Grid.ItemsSource = data;
}

// Wait for a task to finish but ignore its exception (.NET 8)
await backgroundTask.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
` }],
      qa: [['Does ConfigureAwait(false) matter in ASP.NET Core application code?', 'Not for correctness: ASP.NET Core has no SynchronizationContext. It still matters in libraries that might run under UI frameworks or legacy ASP.NET.']],
      related: ['async-await', 'async-pitfalls']
    },
    {
      id: 'valuetask',
      title: 'ValueTask',
      level: 3,
      tags: ['valuetask', 'allocations', 'performance'],
      summary: '`ValueTask<T>` avoids allocating a `Task` when a method usually completes synchronously, such as a cache hit. It has strict usage rules, so use it only where it pays off.',
      points: [
        'Good fit: hot paths that often return a cached or buffered result immediately.',
        'Await a `ValueTask` exactly once. Do not await it twice, call `.Result` before it completes, or use it with `WhenAll` directly.',
        'Convert with `.AsTask()` if you need Task features.',
        'Interfaces that may have synchronous implementations (`IAsyncEnumerator<T>.MoveNextAsync`, `IAsyncDisposable`) use ValueTask.',
        'When unsure, return `Task`; it is simpler and safer.'
      ],
      code: [{ src: c`
public sealed class PriceCache(IPriceApi api)
{
    private readonly ConcurrentDictionary<string, decimal> _cache = new();

    public ValueTask<decimal> GetAsync(string sku, CancellationToken ct)
    {
        if (_cache.TryGetValue(sku, out var price))
            return ValueTask.FromResult(price);          // no allocation on a hit
        return new ValueTask<decimal>(FetchAsync(sku, ct));
    }

    private async Task<decimal> FetchAsync(string sku, CancellationToken ct)
    {
        var price = await api.GetPriceAsync(sku, ct);
        _cache[sku] = price;
        return price;
    }
}

decimal p = await cache.GetAsync("A-1", ct);   // await once, immediately
` }],
      qa: [['Name a rule you must follow when consuming a ValueTask.', 'Await it only once (and do not read Result before it completes); call AsTask() if you need to await it multiple times or combine it.']],
      related: ['tasks', 'boxing-allocations']
    },
    {
      id: 'async-streams',
      title: 'Async streams',
      level: 2,
      tags: ['iasyncenumerable', 'await foreach', 'streaming'],
      summary: '`IAsyncEnumerable<T>` produces items asynchronously one at a time. Consume it with `await foreach`, which suits paging APIs, database streaming and server-sent results.',
      points: [
        'Write producers with `async IAsyncEnumerable<T>` and `yield return`.',
        'Accept cancellation with `[EnumeratorCancellation] CancellationToken ct` and pass tokens via `.WithCancellation(ct)`.',
        'EF Core queries can stream with `AsAsyncEnumerable()`; ASP.NET Core can stream `IAsyncEnumerable<T>` responses as JSON.',
        '`System.Linq.AsyncEnumerable` (built into .NET 10) adds LINQ operators for async streams.'
      ],
      code: [{ src: c`
public async IAsyncEnumerable<Customer> GetAllAsync(
    [EnumeratorCancellation] CancellationToken ct = default)
{
    string? cursor = null;
    do
    {
        var page = await _api.GetCustomersAsync(cursor, ct);
        foreach (var customer in page.Items)
            yield return customer;
        cursor = page.NextCursor;
    } while (cursor is not null);
}

await foreach (var c in client.GetAllAsync().WithCancellation(ct))
    Console.WriteLine(c.Name);

// Minimal API streams items as they are produced
app.MapGet("/customers", (CustomerClient client, CancellationToken ct) => client.GetAllAsync(ct));
` }],
      qa: [['What attribute lets an async iterator receive a token passed through WithCancellation?', '[EnumeratorCancellation] on its CancellationToken parameter.']],
      related: ['iterators-yield', 'channels', 'cancellation']
    },
    {
      id: 'parallelism',
      title: 'Parallel loops and PLINQ',
      level: 2,
      tags: ['parallel', 'plinq', 'cpu-bound'],
      summary: '`Parallel.For`, `Parallel.ForEach` and PLINQ split CPU-bound work across cores. `Parallel.ForEachAsync` adds bounded concurrency for async IO work.',
      points: [
        'Parallelism only helps CPU-bound work with enough items; small loops get slower from overhead.',
        'Limit concurrency with `MaxDegreeOfParallelism`, especially for IO against a shared service.',
        'Shared state must be thread-safe; prefer per-thread local results combined at the end.',
        'Do not use `Parallel.ForEach` with async lambdas: it does not await them. Use `Parallel.ForEachAsync`.',
        'PLINQ: `.AsParallel()`; ordering is not preserved unless you add `.AsOrdered()`.'
      ],
      code: [{ src: c`
// CPU-bound: resize images on all cores
Parallel.ForEach(files, new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount },
    file => ResizeImage(file));

// Async IO with bounded concurrency
await Parallel.ForEachAsync(orderIds, new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = ct },
    async (id, token) => await SyncOrderAsync(id, token));

// PLINQ
long sum = Enumerable.Range(1, 50_000_000).AsParallel().Where(n => n % 3 == 0).Sum(n => (long)n);

// Thread-local accumulation, combined once per worker
long total = 0;
Parallel.For(0, data.Length, () => 0L,
    (i, _, local) => local + Score(data[i]),
    local => Interlocked.Add(ref total, local));
` }],
      warn: '`Parallel.ForEach(items, async item => ...)` compiles but turns the lambda into `async void`: the loop finishes before the work does and exceptions are lost.',
      qa: [['What is wrong with passing an async lambda to Parallel.ForEach?', 'It becomes async void: ForEach does not wait for the awaited work and cannot observe its exceptions. Use Parallel.ForEachAsync.']],
      related: ['threads-threadpool', 'locking', 'tasks']
    },
    {
      id: 'locking',
      title: 'Locks and synchronization primitives',
      level: 3,
      tags: ['lock', 'semaphoreslim', 'interlocked', 'thread safety'],
      summary: 'When threads share mutable state, protect it. Pick the lightest primitive that works: `Interlocked` for single values, `lock` for short critical sections, `SemaphoreSlim` when you need to `await` inside.',
      points: [
        '`lock` (Monitor) is fast and reentrant. Since .NET 9, lock on a dedicated `System.Threading.Lock` object for better performance.',
        'You cannot `await` inside a `lock`. Use `SemaphoreSlim(1, 1)` with `WaitAsync` and release in `finally`.',
        '`Interlocked.Increment`, `Add`, `Exchange` and `CompareExchange` update single variables atomically without locks.',
        '`ReaderWriterLockSlim` allows many readers or one writer; useful only for read-heavy, long critical sections.',
        'Avoid deadlocks: always take multiple locks in the same order and keep critical sections short.'
      ],
      code: [{ src: c`
public sealed class Counter
{
    private readonly Lock _gate = new();          // .NET 9 Lock type
    private readonly Dictionary<string, int> _hits = new();
    private long _total;

    public void Hit(string page)
    {
        Interlocked.Increment(ref _total);         // lock-free
        lock (_gate)
        {
            _hits[page] = _hits.GetValueOrDefault(page) + 1;
        }
    }
}

public sealed class TokenProvider(IAuthApi api)
{
    private readonly SemaphoreSlim _refresh = new(1, 1);
    private string? _token;

    public async Task<string> GetAsync(CancellationToken ct)
    {
        if (_token is not null) return _token;
        await _refresh.WaitAsync(ct);              // async-friendly mutual exclusion
        try
        {
            return _token ??= await api.FetchTokenAsync(ct);
        }
        finally { _refresh.Release(); }
    }
}
` }],
      qa: [['Why can you not await inside a lock statement?', 'Monitor locks are thread-affine: the continuation after await may run on a different thread, which could not release the lock. The compiler forbids it; use SemaphoreSlim.WaitAsync.']],
      related: ['concurrent-collections', 'memory-model', 'singleton']
    },
    {
      id: 'concurrent-collections',
      title: 'Concurrent collections',
      level: 2,
      tags: ['concurrentdictionary', 'thread safety'],
      summary: '`System.Collections.Concurrent` provides thread-safe collections: `ConcurrentDictionary`, `ConcurrentQueue`, `ConcurrentBag` and `BlockingCollection`.',
      points: [
        'Each single operation is atomic, but a sequence of calls is not. Use the compound methods (`GetOrAdd`, `AddOrUpdate`, `TryUpdate`).',
        '`GetOrAdd(key, factory)` may run the factory more than once under contention; wrap values in `Lazy<T>` when creation must happen once.',
        '`ConcurrentQueue<T>` is a lock-free FIFO; for producer/consumer with waiting, prefer `Channel<T>`.',
        'Immutable collections plus `ImmutableInterlocked` are an alternative for read-mostly data.'
      ],
      code: [{ src: c`
var cache = new ConcurrentDictionary<string, Lazy<Task<Config>>>();

Task<Config> GetConfig(string tenant) =>
    cache.GetOrAdd(tenant, t => new Lazy<Task<Config>>(() => LoadConfigAsync(t))).Value;

var wordCounts = new ConcurrentDictionary<string, int>();
Parallel.ForEach(words, w => wordCounts.AddOrUpdate(w, 1, (_, old) => old + 1));

// Not atomic: another thread can change the value between the two calls
if (!wordCounts.ContainsKey("x")) wordCounts["x"] = 0;   // race
wordCounts.TryAdd("x", 0);                               // atomic
` }],
      qa: [['Why wrap ConcurrentDictionary values in Lazy<T>?', 'GetOrAdd can invoke the value factory several times when threads race. Lazy<T> ensures the expensive creation actually runs once.']],
      related: ['locking', 'channels', 'collections']
    },
    {
      id: 'channels',
      title: 'Channels',
      level: 3,
      tags: ['channel', 'producer consumer', 'backpressure'],
      summary: '`System.Threading.Channels` provides fast async producer/consumer queues. Bounded channels apply **backpressure**: producers wait when consumers fall behind.',
      points: [
        '`Channel.CreateBounded<T>(capacity)` limits memory; `CreateUnbounded<T>()` never blocks writers.',
        'Writers call `WriteAsync` and `Complete()`; readers loop with `await foreach (var x in reader.ReadAllAsync(ct))`.',
        '`BoundedChannelFullMode` chooses what happens when full: wait, drop oldest, drop newest or drop the write.',
        'Great for in-process pipelines and decoupling HTTP requests from background processing.',
        'For durability across restarts, use a real message broker instead.'
      ],
      code: [{ src: c`
var channel = Channel.CreateBounded<EmailJob>(new BoundedChannelOptions(100)
{
    FullMode = BoundedChannelFullMode.Wait,
    SingleReader = true
});

// Producer (e.g. an API endpoint)
app.MapPost("/emails", async (EmailJob job, ChannelWriter<EmailJob> writer, CancellationToken ct) =>
{
    await writer.WriteAsync(job, ct);           // waits if 100 jobs are queued
    return Results.Accepted();
});

// Consumer (a BackgroundService)
public sealed class EmailWorker(ChannelReader<EmailJob> reader, IEmailSender sender) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var job in reader.ReadAllAsync(stoppingToken))
            await sender.SendAsync(job, stoppingToken);
    }
}

builder.Services.AddSingleton(channel.Reader);
builder.Services.AddSingleton(channel.Writer);
builder.Services.AddHostedService<EmailWorker>();
` }],
      qa: [['What is backpressure in a bounded channel?', 'When the channel is full, WriteAsync waits until consumers make room, so a fast producer slows down instead of using unbounded memory.']],
      related: ['background-services', 'async-streams', 'pub-sub']
    },
    {
      id: 'async-pitfalls',
      title: 'Async pitfalls',
      level: 2,
      tags: ['deadlock', 'async void', 'sync over async'],
      summary: 'Most async bugs come from a handful of mistakes: blocking on tasks, `async void`, forgotten awaits, and fire-and-forget work that dies silently.',
      points: [
        '**Sync over async** (`.Result`, `.Wait()`, `GetAwaiter().GetResult()`) blocks threads, causes starvation, and deadlocks under a SynchronizationContext.',
        '**async void** exceptions crash the process and cannot be awaited; only use it for event handlers.',
        '**Forgotten await**: the task runs unobserved and exceptions vanish. Enable warning CS4014 as an error.',
        '**Fire-and-forget in a request**: the scope (and `DbContext`) is disposed when the request ends. Hand work to a queue or `BackgroundService`.',
        '**Task.Run in ASP.NET Core** for IO work just moves the wait to another pool thread. It helps only for CPU work.',
        '**Async over sync**: wrapping blocking code in `Task.Run` and calling it "async" hides the blocking.'
      ],
      code: [{ name: 'Bad.cs', src: c`
public IActionResult Get() =>
    Ok(_service.LoadAsync().Result);            // blocks a pool thread

public async void SaveAsync(Order o) =>          // exceptions crash the process
    await _repo.SaveAsync(o);

public IActionResult Create(Order o)
{
    _ = SendEmailAsync(o);                       // dies when the request scope ends
    return Accepted();
}
` }, { name: 'Good.cs', src: c`
public async Task<IActionResult> Get(CancellationToken ct) =>
    Ok(await _service.LoadAsync(ct));

public async Task SaveAsync(Order o, CancellationToken ct) =>
    await _repo.SaveAsync(o, ct);

public async Task<IActionResult> Create(Order o, CancellationToken ct)
{
    await _emailQueue.WriteAsync(new EmailJob(o.Id), ct);   // processed by a BackgroundService
    return Accepted();
}
` }],
      qa: [['Why is async void dangerous?', 'Callers cannot await it or catch its exceptions; an unhandled exception is raised on the SynchronizationContext or thread pool and usually crashes the process.']],
      related: ['async-await', 'configureawait', 'channels', 'background-services']
    },
    {
      id: 'timers',
      title: 'Timers and TimeProvider',
      level: 2,
      tags: ['periodictimer', 'timeprovider', 'scheduling'],
      summary: '`PeriodicTimer` is the async-friendly way to run work on an interval. `TimeProvider` (.NET 8) abstracts the clock and timers so tests can control time.',
      points: [
        '`await timer.WaitForNextTickAsync(ct)` never overlaps runs: the next tick waits for the current work.',
        '`System.Threading.Timer` fires callbacks on the pool and can overlap if work is slow.',
        '`Task.Delay(TimeSpan, TimeProvider, ct)` and `new PeriodicTimer(period, timeProvider)` accept a provider.',
        'Inject `TimeProvider.System` in production and `FakeTimeProvider` in tests.',
        'For cron schedules, persistence or clustering, use Quartz.NET or Hangfire.'
      ],
      code: [{ src: c`
public sealed class CleanupService(TimeProvider time, ILogger<CleanupService> log, IServiceScopeFactory scopes)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(5), time);
        while (await timer.WaitForNextTickAsync(ct))
        {
            await using var scope = scopes.CreateAsyncScope();
            var repo = scope.ServiceProvider.GetRequiredService<ISessionRepository>();
            int removed = await repo.DeleteExpiredAsync(time.GetUtcNow(), ct);
            log.LogInformation("Removed {Count} expired sessions", removed);
        }
    }
}

builder.Services.AddSingleton(TimeProvider.System);
` }],
      qa: [['Why prefer PeriodicTimer over System.Threading.Timer in async code?', 'It is awaited in a loop, so iterations never overlap and exceptions flow through normal async code; Timer callbacks can overlap and run fire-and-forget.']],
      related: ['background-services', 'testing-time', 'background-jobs']
    },
    {
      id: 'memory-model',
      title: 'Memory model and volatile',
      level: 4,
      tags: ['memory model', 'volatile', 'interlocked', 'lock-free'],
      summary: 'Compilers and CPUs reorder reads and writes for speed. Without synchronization, one thread may never see another thread\'s write, or see writes in a surprising order.',
      points: [
        '`lock`, `Interlocked`, `Volatile.Read/Write` and task boundaries create memory barriers that make writes visible.',
        'A plain `bool` flag polled in a loop may be cached in a register forever; use `Volatile.Read` or a `CancellationToken`.',
        'The .NET memory model is stronger than ECMA requires on x64, but Arm64 reorders more. Code that "works on my machine" can break on Arm.',
        'Lock-free code is hard to get right; prefer higher-level primitives (channels, concurrent collections, locks).',
        '**False sharing**: two threads writing variables on the same cache line slow each other down.'
      ],
      code: [{ src: c`
public sealed class Worker
{
    private bool _stop;                 // plain field: may never be observed

    public void Run()
    {
        while (!Volatile.Read(ref _stop))   // forces a fresh read each time
            DoWork();
    }

    public void Stop() => Volatile.Write(ref _stop, true);
}

// Lock-free "set once" with CompareExchange
private Config? _config;
public Config GetConfig()
{
    var existing = Volatile.Read(ref _config);
    if (existing is not null) return existing;
    var created = LoadConfig();
    return Interlocked.CompareExchange(ref _config, created, null) ?? created;
}
` }],
      qa: [['Why might a loop polling a plain bool field never stop?', 'The JIT may hoist the read out of the loop and keep the value in a register, so the other thread\'s write is never observed. Volatile.Read or a lock prevents that.']],
      related: ['locking', 'concurrent-collections']
    }
  ]
});
