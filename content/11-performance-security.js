DN.track({
  id: 'perf-security',
  title: 'Performance & Security',
  ns: 'Quality',
  stage: 'Ecosystem',
  blurb: 'How to find and fix real performance problems, and how to keep a .NET app secure: injection, XSS, CSRF, secrets, password hashing, cryptography and safe regular expressions.',
  topics: [
    {
      id: 'performance-mindset',
      title: 'Performance mindset',
      level: 2,
      tags: ['performance', 'profiling', 'measurement'],
      summary: 'Measure before optimising. Most slowness comes from IO patterns (N+1 queries, chatty HTTP calls, missing indexes) rather than CPU-bound C#, and allocations matter more than micro-tricks.',
      points: [
        'Define the goal first: latency percentile (p95, p99), throughput or memory, under a realistic load.',
        'Find the bottleneck with a profiler, traces or counters; do not guess.',
        'Fix the biggest cost first: database round trips, missing caching, serial calls that could run concurrently.',
        'Then reduce allocations on hot paths: spans, pooling, avoiding LINQ in tight loops, presized collections.',
        'Upgrade .NET: every release brings measurable runtime and library speedups for free.',
        'Verify every change with a benchmark or load test (k6, NBomber, Bombardier).'
      ],
      table: {
        title: 'Rough costs to keep in mind',
        head: ['Operation', 'Order of magnitude'],
        rows: [
          ['Method call / field access', 'nanoseconds'],
          ['Small allocation (gen 0)', 'tens of nanoseconds, plus later GC work'],
          ['Uncontended lock', 'tens of nanoseconds'],
          ['Exception throw and catch', 'microseconds'],
          ['Local Redis or same-datacenter call', 'hundreds of microseconds to 1 ms'],
          ['Database query', '1 to 100+ ms'],
          ['Cross-region HTTP call', '50 to 300 ms']
        ]
      },
      code: [{ src: c`
// Serial IO: total = sum of all calls
var user = await users.GetAsync(id, ct);
var orders = await ordersApi.GetAsync(id, ct);
var points = await loyalty.GetAsync(id, ct);

// Concurrent IO: total = slowest call
var userTask = users.GetAsync(id, ct);
var ordersTask = ordersApi.GetAsync(id, ct);
var pointsTask = loyalty.GetAsync(id, ct);
await Task.WhenAll(userTask, ordersTask, pointsTask);

// Presize collections when the count is known
var result = new List<OrderDto>(orders.Count);
var lookup = new Dictionary<int, Product>(products.Count);
` }],
      qa: [['What should you do before optimising code?', 'Define a measurable goal and profile or measure to find the actual bottleneck; optimising without data often targets code that does not matter.']],
      related: ['benchmarking', 'diagnostics-tools', 'efcore-performance', 'boxing-allocations']
    },
    {
      id: 'string-performance',
      title: 'Fast string handling',
      level: 3,
      tags: ['strings', 'spans', 'searchvalues', 'allocations'],
      summary: 'Strings are immutable, so careless code allocates heavily. Spans, `string.Create`, interpolation handlers, `SearchValues` and UTF-8 APIs make string-heavy code fast.',
      points: [
        'Parse with `ReadOnlySpan<char>` overloads (`int.Parse(span)`) instead of `Substring` and `Split`.',
        '`string.Create(length, state, (span, s) => ...)` writes directly into the new string\'s memory.',
        '`SearchValues<char>` (.NET 8) precomputes a fast vectorised lookup for `IndexOfAny` and `ContainsAny`.',
        'Interpolation into a `Span<char>` with `TryWrite` or `stackalloc` buffers avoids intermediate strings.',
        'Work in UTF-8 (`"text"u8`, `Utf8JsonWriter`, `Utf8Formatter`) when data arrives and leaves as bytes.'
      ],
      code: [{ src: c`
private static readonly SearchValues<char> Invalid = SearchValues.Create("<>:\"/\\|?*");

static bool IsValidFileName(ReadOnlySpan<char> name) =>
    !name.IsEmpty && name.IndexOfAny(Invalid) < 0;

// Build a masked card number with one allocation
static string Mask(string card) => string.Create(card.Length, card, static (span, src) =>
{
    span.Fill('*');
    src.AsSpan(src.Length - 4).CopyTo(span[^4..]);
});

// Format into a stack buffer, no intermediate strings
Span<char> buffer = stackalloc char[64];
if (buffer.TryWrite($"{orderId}:{total:F2}", out int written))
    cache.Set(buffer[..written].ToString(), order);

ReadOnlySpan<byte> header = "Content-Type: application/json"u8;   // UTF-8 literal, no allocation
` }],
      qa: [['What does SearchValues provide?', 'A precomputed, vectorised set of values for fast IndexOfAny and ContainsAny searches, reused across calls.']],
      related: ['span-memory', 'strings', 'regex']
    },
    {
      id: 'collection-performance',
      title: 'Collection performance',
      level: 3,
      tags: ['frozen collections', 'collectionsmarshal', 'capacity'],
      summary: 'Collections are often the hidden cost in hot paths. Presize them, choose frozen collections for read-mostly data, and use `CollectionsMarshal` for in-place access when it matters.',
      points: [
        'Pass a capacity when the size is known: resizing copies the whole backing array.',
        '`FrozenDictionary` and `FrozenSet` (.NET 8) cost more to build but give faster lookups than `Dictionary`; ideal for configuration and lookup tables.',
        '`CollectionsMarshal.AsSpan(list)` iterates a `List<T>` without bounds checks or enumerator overhead.',
        'Iterate `List<T>` and arrays with `foreach` over the concrete type; going through `IEnumerable<T>` allocates an enumerator and blocks some optimisations.',
        'Dictionary lookup alternate keys (.NET 9) let you look up string keys with a `ReadOnlySpan<char>` without allocating.'
      ],
      code: [{ src: c`
private static readonly FrozenDictionary<string, decimal> TaxRates = new Dictionary<string, decimal>
{
    ["VN"] = 0.10m, ["DE"] = 0.19m, ["US-CA"] = 0.0725m
}.ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);

// Span over a list: fast loops
List<int> values = Load();
long sum = 0;
foreach (int v in CollectionsMarshal.AsSpan(values)) sum += v;

// Look up by span without allocating a string (.NET 9)
var counts = new Dictionary<string, int>(StringComparer.Ordinal);
var lookup = counts.GetAlternateLookup<ReadOnlySpan<char>>();
foreach (var range in text.AsSpan().Split(' '))
{
    ReadOnlySpan<char> word = text.AsSpan()[range];
    lookup[word] = lookup.TryGetValue(word, out int n) ? n + 1 : 1;
}
` }],
      qa: [['When is FrozenDictionary a good choice?', 'When data is built once (for example at startup) and read many times; it spends extra time at creation to make every lookup faster.']],
      related: ['collections', 'ref-structs', 'span-memory']
    },
    {
      id: 'memory-caching',
      title: 'In-memory caching',
      level: 2,
      tags: ['imemorycache', 'caching', 'expiration'],
      summary: '`IMemoryCache` stores objects in the process for fast reuse. Set expirations and size limits, and remember each instance has its own cache.',
      points: [
        'Use absolute expiration for data that goes stale, sliding expiration for data that is reused while active, often both.',
        'Set `SizeLimit` and entry sizes so the cache cannot grow without bound.',
        '`GetOrCreateAsync` is not stampede-safe: concurrent misses all run the factory. Use `HybridCache` or a lock per key when that matters.',
        'Cached objects are shared references: never mutate them after caching.',
        'With several instances, in-memory caches diverge; add a distributed cache or short expirations.'
      ],
      code: [{ src: c`
builder.Services.AddMemoryCache(o => o.SizeLimit = 10_000);

public sealed class CategoryService(IMemoryCache cache, ICategoryRepository repo)
{
    public Task<IReadOnlyList<Category>> GetAllAsync(CancellationToken ct) =>
        cache.GetOrCreateAsync("categories:all", entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(30);
            entry.SlidingExpiration = TimeSpan.FromMinutes(5);
            entry.Size = 1;
            return repo.GetAllAsync(ct);
        })!;

    public void Invalidate() => cache.Remove("categories:all");
}
` }],
      qa: [['Why set SizeLimit on IMemoryCache?', 'Without a limit the cache can grow until the process runs out of memory; with SizeLimit, entries must declare a size and the cache evicts entries when full.']],
      related: ['web-caching', 'cache-aside', 'redis-cache']
    },
    {
      id: 'owasp-aspnet',
      title: 'Web security essentials (OWASP)',
      level: 2,
      tags: ['owasp', 'xss', 'csrf', 'sql injection'],
      summary: 'Most breaches exploit a short list of mistakes from the OWASP Top 10. ASP.NET Core protects against many by default; know where those defaults stop.',
      points: [
        '**Injection**: always use parameters (EF Core, Dapper and `FromSql` do); never concatenate input into SQL, shell commands or LDAP queries.',
        '**XSS**: Razor encodes output by default. Danger comes from `Html.Raw`, `MarkupString` and building HTML in JavaScript. Add a Content Security Policy.',
        '**CSRF**: cookie-authenticated forms need antiforgery tokens (on by default for Razor forms and Minimal API form binding). Bearer-token APIs are not vulnerable in the same way.',
        '**Broken access control**: check ownership on every resource (`/orders/123` must belong to the caller), not just authentication.',
        '**Mass assignment / over-posting**: bind to request DTOs, never directly to entities.',
        'Send security headers (HSTS, `X-Content-Type-Options`, CSP), keep packages patched, and log security events.'
      ],
      code: [{ name: 'Bad.cs', src: c`
// SQL injection
var users = db.Users.FromSqlRaw("SELECT * FROM Users WHERE Name = '" + name + "'");

// Over-posting: a client can set IsAdmin or Balance
app.MapPut("/users/{id}", async (int id, User user, AppDb db) => { db.Update(user); await db.SaveChangesAsync(); });

// IDOR: any logged-in user can read any order
app.MapGet("/orders/{id}", (int id, AppDb db) => db.Orders.Find(id)).RequireAuthorization();
` }, { name: 'Good.cs', src: c`
var users = db.Users.FromSql($"SELECT * FROM Users WHERE Name = {name}");   // parameterised

app.MapPut("/users/{id}", async (int id, UpdateProfile dto, AppDb db, ClaimsPrincipal me) =>
{
    var user = await db.Users.FindAsync(id);
    if (user is null || user.Id != me.GetUserId()) return Results.NotFound();
    user.DisplayName = dto.DisplayName;                                      // only allowed fields
    await db.SaveChangesAsync();
    return Results.NoContent();
}).RequireAuthorization();

app.Use(async (ctx, next) =>
{
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["Content-Security-Policy"] = "default-src 'self'";
    await next(ctx);
});
app.UseHsts();
` }],
      qa: [['What is an IDOR vulnerability?', 'Insecure Direct Object Reference: the app exposes an identifier (such as /orders/123) and fails to check that the caller is allowed to access that specific object.']],
      related: ['authorization', 'secrets-management', 'ado-net', 'cors']
    },
    {
      id: 'secrets-management',
      title: 'Secrets management',
      level: 1,
      tags: ['secrets', 'key vault', 'user secrets'],
      summary: 'Secrets (connection strings, API keys, certificates) must never be committed to source control. Use user secrets locally and a secret store or managed identity in production.',
      points: [
        '**Development**: `dotnet user-secrets` stores values outside the repo, loaded automatically in the Development environment.',
        '**Production**: Azure Key Vault, AWS Secrets Manager, HashiCorp Vault or Kubernetes secrets, loaded as configuration.',
        'Prefer **managed identities** or workload identity so there is no secret at all for cloud resources.',
        'Rotate secrets regularly and on any suspected leak; scan repos with secret scanning (GitHub push protection, gitleaks).',
        'Never log secrets or full connection strings.'
      ],
      code: [{ src: c`
// Load Key Vault secrets into configuration using the app's managed identity
builder.Configuration.AddAzureKeyVault(
    new Uri($"https://{builder.Configuration["KeyVaultName"]}.vault.azure.net/"),
    new DefaultAzureCredential());

// No password in the connection string: managed identity authentication
// "Server=tcp:shop.database.windows.net;Database=shop;Authentication=Active Directory Default"

// Secrets come in through configuration like everything else
var apiKey = builder.Configuration["Payments:ApiKey"];
` }, { name: 'Terminal', lang: 'sh', src: c`
dotnet user-secrets init
dotnet user-secrets set "Payments:ApiKey" "sk_test_123"
dotnet user-secrets list
` }],
      qa: [['Where are .NET user secrets stored?', 'In a JSON file in your user profile (outside the project folder), keyed by the project UserSecretsId, so they are never committed.']],
      related: ['configuration', 'owasp-aspnet']
    },
    {
      id: 'password-hashing',
      title: 'Password hashing',
      level: 2,
      tags: ['passwords', 'pbkdf2', 'argon2', 'hashing'],
      summary: 'Never store passwords, and never hash them with fast algorithms like SHA-256. Use a slow, salted password hash: PBKDF2 (built in), bcrypt or Argon2id.',
      points: [
        '`PasswordHasher<TUser>` from ASP.NET Core Identity uses PBKDF2 with HMAC-SHA512, a random salt and a high iteration count, and supports rehashing when parameters change.',
        '`Rfc2898DeriveBytes.Pbkdf2` gives direct PBKDF2 access.',
        'Argon2id (via a library such as Konscious or Isopoh) is the OWASP first choice when available.',
        'Compare hashes with constant-time comparison (`CryptographicOperations.FixedTimeEquals`).',
        'Better still, delegate authentication to an identity provider and avoid storing passwords at all.'
      ],
      code: [{ src: c`
var hasher = new PasswordHasher<User>();

string hash = hasher.HashPassword(user, "correct horse battery staple");

var result = hasher.VerifyHashedPassword(user, hash, attempt);
if (result == PasswordVerificationResult.SuccessRehashNeeded)
    user.PasswordHash = hasher.HashPassword(user, attempt);       // upgrade old hashes
bool ok = result != PasswordVerificationResult.Failed;

// Raw PBKDF2
byte[] salt = RandomNumberGenerator.GetBytes(16);
byte[] key = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations: 600_000, HashAlgorithmName.SHA256, outputLength: 32);
bool same = CryptographicOperations.FixedTimeEquals(key, storedKey);
` }],
      qa: [['Why is SHA-256 unsuitable for password storage?', 'It is designed to be fast, so attackers can test billions of guesses per second; password hashes must be deliberately slow and salted.']],
      related: ['cryptography', 'identity-libraries']
    },
    {
      id: 'cryptography',
      title: 'Cryptography basics',
      level: 3,
      tags: ['aes-gcm', 'hmac', 'data protection', 'random'],
      summary: 'Use high-level, well-reviewed APIs: ASP.NET Core Data Protection for app-level encryption, `AesGcm` for authenticated encryption, HMAC for integrity, and `RandomNumberGenerator` for tokens.',
      points: [
        '**Data Protection API** (`IDataProtector`) encrypts cookies, tokens and small payloads with automatic key management and rotation.',
        '**AesGcm** provides authenticated encryption: never reuse a nonce with the same key.',
        '**HMACSHA256** signs data so tampering is detected (webhooks, signed URLs).',
        '`Random` is not secure; use `RandomNumberGenerator.GetBytes` or `GetHexString` for tokens and keys.',
        'Never invent your own crypto, and never use ECB mode, MD5 or SHA-1 for security.'
      ],
      code: [{ src: c`
// App-level encryption with key management handled for you
public sealed class UnsubscribeLinks(IDataProtectionProvider provider)
{
    private readonly ITimeLimitedDataProtector _protector =
        provider.CreateProtector("unsubscribe-links").ToTimeLimitedDataProtector();

    public string Create(string email) => _protector.Protect(email, TimeSpan.FromDays(30));
    public string Read(string token) => _protector.Unprotect(token);   // throws if tampered or expired
}

// Verify a webhook signature
static bool IsValidSignature(byte[] body, string signatureHex, byte[] secret)
{
    byte[] expected = HMACSHA256.HashData(secret, body);
    return CryptographicOperations.FixedTimeEquals(expected, Convert.FromHexString(signatureHex));
}

// Secure random token
string resetToken = RandomNumberGenerator.GetHexString(64, lowercase: true);
` }],
      qa: [['Why is reusing a nonce with AES-GCM dangerous?', 'Nonce reuse under the same key breaks confidentiality and lets attackers forge messages, defeating the authenticated encryption.']],
      related: ['password-hashing', 'secrets-management']
    },
    {
      id: 'regex',
      title: 'Regular expressions done right',
      level: 3,
      tags: ['regex', 'generatedregex', 'redos'],
      summary: 'Regex is powerful but can be slow or even a denial-of-service risk. Use the source-generated `[GeneratedRegex]`, set timeouts for untrusted input, and consider `RegexOptions.NonBacktracking`.',
      points: [
        '`[GeneratedRegex]` (.NET 7) emits optimised C# at compile time: fast, readable in the IDE, AOT-friendly.',
        'Catastrophic backtracking (ReDoS): patterns such as `(a+)+$` can take exponential time on crafted input.',
        'Pass a `matchTimeout` when matching user input, or use `RegexOptions.NonBacktracking` for guaranteed linear time.',
        'Simple checks are often clearer and faster with string or span methods.',
        'Use `EnumerateMatches` and `IsMatch(ReadOnlySpan<char>)` to avoid allocating `Match` objects.'
      ],
      code: [{ src: c`
public static partial class Patterns
{
    [GeneratedRegex(@"^[A-Z]{3}-\d{4}$", RegexOptions.CultureInvariant, matchTimeoutMilliseconds: 100)]
    public static partial Regex Sku();

    [GeneratedRegex(@"\b\d{4}-\d{2}-\d{2}\b")]
    public static partial Regex IsoDate();
}

bool valid = Patterns.Sku().IsMatch("MUG-0042");

foreach (ValueMatch m in Patterns.IsoDate().EnumerateMatches(logLine))   // no Match allocations
    Console.WriteLine(logLine.AsSpan(m.Index, m.Length).ToString());

// Untrusted pattern or input: linear-time engine
var safe = new Regex(userPattern, RegexOptions.NonBacktracking, TimeSpan.FromMilliseconds(200));
` }],
      qa: [['What is ReDoS?', 'Regular-expression denial of service: crafted input triggers catastrophic backtracking so a match takes exponential time and ties up CPU.']],
      related: ['strings', 'string-performance', 'source-generators']
    }
  ]
});
