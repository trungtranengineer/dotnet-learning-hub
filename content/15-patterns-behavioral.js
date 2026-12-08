DN.track({
  id: 'behavioral',
  title: 'Behavioral Patterns',
  ns: 'Design.Behavioral',
  stage: 'Design',
  patterns: true,
  blurb: 'How objects communicate and share responsibility: Chain of Responsibility, Command, Interpreter, Iterator, Mediator, Memento, Observer, State, Strategy, Template Method and Visitor.',
  topics: [
    {
      id: 'chain-of-responsibility',
      title: 'Chain of Responsibility',
      level: 2,
      tags: ['gof', 'behavioral', 'pipeline', 'handlers'],
      summary: 'Pass a request along a chain of handlers. Each handler decides to process it, pass it on, or both, so the sender does not need to know which handler will deal with it.',
      points: [
        '**Participants**: Handler (interface with a link to the next handler), ConcreteHandlers, Client.',
        'Two flavours: the first capable handler stops the chain (approval limits), or every handler does its part and calls next (middleware).',
        'Handlers are independent and can be reordered, added or removed.',
        'Make sure some handler deals with the request, or define what happens at the end of the chain.'
      ],
      use: ['Several objects may handle a request and the handler is chosen at run time.', 'You want a configurable pipeline of processing steps.'],
      avoid: ['There is exactly one handler; call it directly.', 'Debugging a long implicit chain would be harder than an explicit sequence.'],
      code: [{ src: c`
public abstract class ApprovalHandler
{
    private ApprovalHandler? _next;
    public ApprovalHandler SetNext(ApprovalHandler next) { _next = next; return next; }

    public string Approve(PurchaseRequest request) =>
        CanApprove(request) ? $"Approved by {Role}" : _next?.Approve(request) ?? "Rejected: needs board review";

    protected abstract string Role { get; }
    protected abstract bool CanApprove(PurchaseRequest request);
}

public sealed class TeamLead : ApprovalHandler { protected override string Role => "team lead"; protected override bool CanApprove(PurchaseRequest r) => r.Amount <= 1_000; }
public sealed class Manager  : ApprovalHandler { protected override string Role => "manager";   protected override bool CanApprove(PurchaseRequest r) => r.Amount <= 10_000; }
public sealed class Director : ApprovalHandler { protected override string Role => "director";  protected override bool CanApprove(PurchaseRequest r) => r.Amount <= 100_000; }

var chain = new TeamLead();
chain.SetNext(new Manager()).SetNext(new Director());

Console.WriteLine(chain.Approve(new PurchaseRequest(750)));      // Approved by team lead
Console.WriteLine(chain.Approve(new PurchaseRequest(42_000)));   // Approved by director
Console.WriteLine(chain.Approve(new PurchaseRequest(500_000)));  // Rejected: needs board review

public record PurchaseRequest(decimal Amount);
` }],
      real: 'The ASP.NET Core middleware pipeline, `HttpClient` `DelegatingHandler` chains, MediatR pipeline behaviors and exception filters are chains of responsibility.',
      qa: [['Give two variants of Chain of Responsibility.', 'One where the first handler able to process the request stops the chain (approvals), and one where every handler processes and passes it on (middleware pipelines).']],
      related: ['middleware', 'pipeline-pattern', 'decorator', 'command']
    },
    {
      id: 'command',
      title: 'Command',
      level: 2,
      tags: ['gof', 'behavioral', 'undo', 'queue'],
      summary: 'Encapsulate a request as an object, so you can parameterise, queue, log, retry and undo operations. The invoker triggers commands without knowing what they do.',
      points: [
        '**Participants**: Command (interface with `Execute`, optionally `Undo`), ConcreteCommand (holds receiver and parameters), Receiver (does the work), Invoker (triggers commands).',
        'Commands as data enable job queues, audit logs, macros, retries and undo/redo stacks.',
        'In CQRS, a "command" is a message expressing intent to change state, handled by one handler; same idea, distributed.',
        'Keep commands small and serialisable when they cross process boundaries.'
      ],
      use: ['You need undo/redo, queuing, scheduling or logging of operations.', 'UI elements or jobs should trigger operations without knowing the details.'],
      avoid: ['A direct method call is enough and nothing needs to be queued, logged or undone.'],
      code: [{ src: c`
public interface IEditorCommand
{
    void Execute();
    void Undo();
}

public sealed class Document { public StringBuilder Text { get; } = new(); }

public sealed class InsertText(Document doc, int position, string text) : IEditorCommand
{
    public void Execute() => doc.Text.Insert(position, text);
    public void Undo() => doc.Text.Remove(position, text.Length);
}

public sealed class DeleteText(Document doc, int position, int length) : IEditorCommand
{
    private string _removed = "";
    public void Execute() { _removed = doc.Text.ToString(position, length); doc.Text.Remove(position, length); }
    public void Undo() => doc.Text.Insert(position, _removed);
}

public sealed class Editor   // invoker
{
    private readonly Stack<IEditorCommand> _undo = new();
    private readonly Stack<IEditorCommand> _redo = new();

    public void Run(IEditorCommand cmd) { cmd.Execute(); _undo.Push(cmd); _redo.Clear(); }
    public void Undo() { if (_undo.TryPop(out var c)) { c.Undo(); _redo.Push(c); } }
    public void Redo() { if (_redo.TryPop(out var c)) { c.Execute(); _undo.Push(c); } }
}

var doc = new Document();
var editor = new Editor();
editor.Run(new InsertText(doc, 0, "Hello world"));
editor.Run(new DeleteText(doc, 5, 6));
editor.Undo();
Console.WriteLine(doc.Text);   // Hello world
` }],
      real: 'WPF and MAUI `ICommand`, MediatR and CQRS commands, Hangfire jobs (serialised method calls), and `Action` delegates queued on the thread pool are all commands.',
      qa: [['Why does turning a request into an object enable undo?', 'The command object keeps the parameters (and any state it changed), so it can reverse its own effect later, and a stack of executed commands gives undo and redo.']],
      related: ['cqrs', 'memento', 'mediatr', 'chain-of-responsibility']
    },
    {
      id: 'interpreter',
      title: 'Interpreter',
      level: 3,
      tags: ['gof', 'behavioral', 'grammar', 'dsl'],
      summary: 'Given a simple language, define a class for each grammar rule and interpret sentences by evaluating a tree of those objects (an abstract syntax tree).',
      points: [
        '**Participants**: AbstractExpression (`Interpret(context)`), TerminalExpression, NonterminalExpression (composed of other expressions), Context, Client (builds the tree).',
        'Fits small, stable grammars: rule engines, filters, feature-flag conditions, pricing formulas.',
        'For anything bigger, use a parser library (Sprache, Pidgin, Superpower) or ANTLR, and keep the interpreter for evaluation.',
        'It is a Composite whose operation is evaluation.'
      ],
      use: ['Users or configuration express rules in a small domain-specific language.', 'The grammar is simple and changes rarely.'],
      avoid: ['The grammar is large or performance-critical; generate a parser or compile instead.'],
      code: [{ src: c`
// Grammar: expr := number | variable | expr (+|*) expr | expr > expr
public interface IExpr { decimal Eval(IReadOnlyDictionary<string, decimal> ctx); }

public sealed record Num(decimal Value) : IExpr { public decimal Eval(IReadOnlyDictionary<string, decimal> _) => Value; }
public sealed record Var(string Name) : IExpr { public decimal Eval(IReadOnlyDictionary<string, decimal> ctx) => ctx[Name]; }
public sealed record Add(IExpr L, IExpr R) : IExpr { public decimal Eval(IReadOnlyDictionary<string, decimal> c) => L.Eval(c) + R.Eval(c); }
public sealed record Mul(IExpr L, IExpr R) : IExpr { public decimal Eval(IReadOnlyDictionary<string, decimal> c) => L.Eval(c) * R.Eval(c); }
public sealed record Gt(IExpr L, IExpr R) : IExpr { public decimal Eval(IReadOnlyDictionary<string, decimal> c) => L.Eval(c) > R.Eval(c) ? 1 : 0; }

// Rule: "cartTotal * 0.1 + 5 > 20"
IExpr rule = new Gt(new Add(new Mul(new Var("cartTotal"), new Num(0.1m)), new Num(5)), new Num(20));

var ctx = new Dictionary<string, decimal> { ["cartTotal"] = 180m };
bool qualifies = rule.Eval(ctx) == 1;   // 180 * 0.1 + 5 = 23 > 20 -> true
` }],
      real: 'LINQ expression trees are interpreted by query providers, `Regex` interprets a pattern language, and Razor, JSON path and the configuration binder interpret small languages.',
      qa: [['When is Interpreter a poor choice?', 'For large or complex grammars, or performance-critical evaluation, where a parser generator or compilation to code is more maintainable and faster.']],
      related: ['composite', 'expression-trees', 'visitor', 'specification']
    },
    {
      id: 'iterator',
      title: 'Iterator',
      level: 1,
      tags: ['gof', 'behavioral', 'ienumerable', 'yield'],
      summary: 'Provide a way to access the elements of a collection sequentially without exposing its internal structure. In C# this pattern is built into the language: `IEnumerable<T>`, `foreach` and `yield return`.',
      points: [
        '**Participants**: Iterator (`IEnumerator<T>`: `MoveNext`, `Current`), Aggregate (`IEnumerable<T>`: `GetEnumerator`), and the client (`foreach`).',
        '`yield return` generates the iterator class for you.',
        'Several iterators can traverse the same collection independently.',
        '`IAsyncEnumerable<T>` is the async iterator; LINQ operators are composable iterators.'
      ],
      use: ['You want to traverse a custom structure (tree, paged API, file) with `foreach`.', 'Callers should not depend on the internal representation.'],
      avoid: ['A plain list already gives what callers need.'],
      code: [{ src: c`
public sealed class TreeNode<T>(T value)
{
    public T Value { get; } = value;
    public List<TreeNode<T>> Children { get; } = [];

    // Depth-first iterator without exposing the tree structure
    public IEnumerable<T> DepthFirst()
    {
        var stack = new Stack<TreeNode<T>>();
        stack.Push(this);
        while (stack.TryPop(out var node))
        {
            yield return node.Value;
            for (int i = node.Children.Count - 1; i >= 0; i--) stack.Push(node.Children[i]);
        }
    }

    public IEnumerable<T> BreadthFirst()
    {
        var queue = new Queue<TreeNode<T>>([this]);
        while (queue.TryDequeue(out var node))
        {
            yield return node.Value;
            foreach (var child in node.Children) queue.Enqueue(child);
        }
    }
}

var root = new TreeNode<string>("Electronics");
var phones = new TreeNode<string>("Phones");
phones.Children.Add(new("Android"));
root.Children.AddRange([phones, new TreeNode<string>("Laptops")]);

Console.WriteLine(string.Join(" > ", root.DepthFirst()));    // Electronics > Phones > Android > Laptops
Console.WriteLine(string.Join(" > ", root.BreadthFirst()));  // Electronics > Phones > Laptops > Android
` }],
      real: 'Every collection implements `IEnumerable<T>`; `foreach` is the iterator client; `Directory.EnumerateFiles` and EF Core `AsAsyncEnumerable()` stream results lazily.',
      qa: [['Which C# keyword implements the Iterator pattern for you?', 'yield return (with yield break), which makes the compiler generate an IEnumerator<T> state machine.']],
      related: ['iterators-yield', 'composite', 'async-streams']
    },
    {
      id: 'mediator',
      title: 'Mediator',
      level: 2,
      tags: ['gof', 'behavioral', 'decoupling'],
      summary: 'Define an object that encapsulates how a set of objects interact. Colleagues talk to the mediator instead of to each other, turning many-to-many dependencies into one-to-many.',
      points: [
        '**Participants**: Mediator (interface), ConcreteMediator (coordinates), Colleagues (know only the mediator).',
        'Classic use: UI dialogs where widgets affect each other (selecting a country updates the state list and the shipping options).',
        'In .NET apps, "mediator" often means an in-process request dispatcher such as MediatR, which decouples senders from handlers.',
        'Risk: the mediator becomes a god object containing all the logic.'
      ],
      use: ['Many objects interact in complex ways and direct references create a tangled web.', 'You want to reuse colleagues independently of each other.'],
      avoid: ['Only two objects interact; a direct call is clearer.'],
      code: [{ src: c`
public interface IChatRoom
{
    void Join(Participant p);
    void Send(string from, string message);
}

public sealed class ChatRoom : IChatRoom             // concrete mediator
{
    private readonly Dictionary<string, Participant> _members = [];

    public void Join(Participant p) { _members[p.Name] = p; p.Room = this; }

    public void Send(string from, string message)
    {
        foreach (var (name, member) in _members)
            if (name != from) member.Receive(from, message);
    }
}

public sealed class Participant(string name)         // colleague: knows only the room
{
    public string Name { get; } = name;
    public IChatRoom? Room { get; set; }
    public void Say(string message) => Room?.Send(Name, message);
    public void Receive(string from, string message) => Console.WriteLine($"[{Name}] {from}: {message}");
}

var room = new ChatRoom();
var ana = new Participant("Ana");
var bao = new Participant("Bao");
room.Join(ana);
room.Join(bao);
ana.Say("Deploy is green");   // [Bao] Ana: Deploy is green
` }],
      real: 'MediatR\'s `ISender` and `IPublisher`, SignalR hubs (clients talk through the hub) and the WPF/MAUI messenger in CommunityToolkit.Mvvm (`WeakReferenceMessenger`) are mediators.',
      qa: [['How does Mediator reduce coupling?', 'Colleagues depend only on the mediator rather than on each other, turning a many-to-many web of references into a hub-and-spoke structure.']],
      related: ['mediatr', 'observer', 'facade']
    },
    {
      id: 'memento',
      title: 'Memento',
      level: 2,
      tags: ['gof', 'behavioral', 'snapshot', 'undo'],
      summary: 'Capture and externalise an object\'s internal state as a snapshot, without violating encapsulation, so the object can be restored to that state later.',
      points: [
        '**Participants**: Originator (creates and restores from mementos), Memento (opaque snapshot), Caretaker (stores mementos, never inspects them).',
        'Immutable records make excellent mementos.',
        'Snapshots can be large; store diffs or limit history length for big objects.',
        'Complements Command: commands record operations, mementos record states.'
      ],
      use: ['You need undo, checkpoints or "cancel edit" behaviour.', 'Exposing internal fields for saving would break encapsulation.'],
      avoid: ['State is huge and changes constantly, making snapshots too expensive.'],
      code: [{ src: c`
public sealed class ShoppingCart                     // originator
{
    private readonly List<CartLine> _lines = [];
    private string? _coupon;

    public void Add(string sku, int qty) => _lines.Add(new(sku, qty));
    public void ApplyCoupon(string code) => _coupon = code;
    public override string ToString() => $"{_lines.Count} lines, coupon {_coupon ?? "none"}";

    public CartSnapshot Save() => new([.._lines], _coupon);
    public void Restore(CartSnapshot s) { _lines.Clear(); _lines.AddRange(s.Lines); _coupon = s.Coupon; }

    public sealed record CartSnapshot(IReadOnlyList<CartLine> Lines, string? Coupon);   // memento
}

public record CartLine(string Sku, int Qty);

var cart = new ShoppingCart();
var history = new Stack<ShoppingCart.CartSnapshot>();   // caretaker

cart.Add("MUG", 1);
history.Push(cart.Save());
cart.Add("PEN", 10);
cart.ApplyCoupon("SALE10");
Console.WriteLine(cart);              // 2 lines, coupon SALE10

cart.Restore(history.Pop());
Console.WriteLine(cart);              // 1 lines, coupon none
` }],
      real: 'EF Core\'s change tracker keeps original values (a snapshot) to detect changes and to `Reload`; `IEditableObject` in data binding supports begin, cancel and end edit; event-sourcing snapshots are mementos.',
      qa: [['What role does the caretaker play in Memento?', 'It stores and returns mementos (for example on an undo stack) but never reads or modifies their contents, preserving the originator\'s encapsulation.']],
      related: ['command', 'prototype', 'event-sourcing']
    },
    {
      id: 'observer',
      title: 'Observer',
      level: 1,
      tags: ['gof', 'behavioral', 'events', 'pub-sub'],
      summary: 'Define a one-to-many dependency so that when one object (the subject) changes state, all its dependents (observers) are notified automatically.',
      points: [
        '**Participants**: Subject (attach, detach, notify), Observer (update), ConcreteSubject, ConcreteObserver.',
        'C# has it built in: `event` and delegates, and `IObservable<T>` / `IObserver<T>` (with Rx.NET for composition).',
        'Observers must unsubscribe from long-lived subjects to avoid memory leaks.',
        'Across processes, the same idea becomes publish/subscribe messaging; inside a domain it becomes domain events.'
      ],
      use: ['A change in one object must trigger updates in others you do not want to hard-code.', 'The set of interested parties changes at run time.'],
      avoid: ['Update order matters or chains of notifications become hard to follow.'],
      code: [{ src: c`
public sealed class StockTicker : IObservable<PriceTick>
{
    private readonly List<IObserver<PriceTick>> _observers = [];

    public IDisposable Subscribe(IObserver<PriceTick> observer)
    {
        _observers.Add(observer);
        return new Unsubscriber(() => _observers.Remove(observer));   // dispose = unsubscribe
    }

    public void Publish(PriceTick tick)
    {
        foreach (var o in _observers.ToArray()) o.OnNext(tick);
    }

    private sealed class Unsubscriber(Action onDispose) : IDisposable { public void Dispose() => onDispose(); }
}

public sealed class PriceAlert(string symbol, decimal limit) : IObserver<PriceTick>
{
    public void OnNext(PriceTick t) { if (t.Symbol == symbol && t.Price > limit) Console.WriteLine($"ALERT {symbol} {t.Price}"); }
    public void OnError(Exception error) { }
    public void OnCompleted() { }
}

public record PriceTick(string Symbol, decimal Price);

var ticker = new StockTicker();
using var sub = ticker.Subscribe(new PriceAlert("MSFT", 500m));
ticker.Publish(new PriceTick("MSFT", 512.30m));   // ALERT MSFT 512.30
` }],
      real: 'C# `event`, `INotifyPropertyChanged` in data binding, `IObservable<T>`, `IOptionsMonitor<T>.OnChange`, `IChangeToken` and `CancellationToken.Register` are observers. SignalR pushes the idea to the browser.',
      qa: [['Why can the Observer pattern cause memory leaks in .NET?', 'The subject holds references to observers (for example event handler delegates); if observers do not unsubscribe, they stay reachable as long as the subject lives.']],
      related: ['events', 'pub-sub', 'domain-events', 'mediator']
    },
    {
      id: 'state',
      title: 'State',
      level: 2,
      tags: ['gof', 'behavioral', 'state machine'],
      summary: 'Let an object alter its behaviour when its internal state changes, as if it changed class. Each state is a class that handles requests and decides the next state, replacing sprawling `switch` statements.',
      points: [
        '**Participants**: Context (holds the current state), State (interface), ConcreteStates (implement behaviour and transitions).',
        'Invalid transitions become impossible or explicit errors instead of scattered `if (status == ...)` checks.',
        'For simple workflows, an enum plus a transition table (or the Stateless library) is often enough.',
        'Persist the state as a simple value (enum or string) and rebuild the state object when loading.'
      ],
      use: ['Behaviour depends heavily on state and the same conditionals repeat across many methods.', 'Transitions have rules you want to make explicit.'],
      avoid: ['There are only two or three states with trivial behaviour.'],
      code: [{ src: c`
public sealed class Order
{
    private IOrderState _state = new PendingState();
    public string Status => _state.Name;

    public void Pay() => _state = _state.Pay();
    public void Ship() => _state = _state.Ship();
    public void Cancel() => _state = _state.Cancel();
}

public interface IOrderState
{
    string Name { get; }
    IOrderState Pay()    => throw new InvalidOperationException($"Cannot pay an order that is {Name}.");
    IOrderState Ship()   => throw new InvalidOperationException($"Cannot ship an order that is {Name}.");
    IOrderState Cancel() => throw new InvalidOperationException($"Cannot cancel an order that is {Name}.");
}

public sealed class PendingState : IOrderState
{
    public string Name => "Pending";
    public IOrderState Pay() => new PaidState();
    public IOrderState Cancel() => new CancelledState();
}

public sealed class PaidState : IOrderState
{
    public string Name => "Paid";
    public IOrderState Ship() => new ShippedState();
    public IOrderState Cancel() => new CancelledState();   // refund handled elsewhere
}

public sealed class ShippedState : IOrderState { public string Name => "Shipped"; }
public sealed class CancelledState : IOrderState { public string Name => "Cancelled"; }

var order = new Order();
order.Pay();
order.Ship();
Console.WriteLine(order.Status);   // Shipped
// order.Cancel();                 // throws: Cannot cancel an order that is Shipped.
` }],
      real: 'The async state machines the compiler generates, `Stream` read/write state, `Task` status, and libraries such as Stateless and MassTransit sagas (state machines) apply the pattern.',
      qa: [['How does the State pattern differ from Strategy?', 'In State, the state objects know about each other and trigger transitions as the context changes; in Strategy, the client picks an algorithm and strategies are independent.']],
      related: ['strategy', 'saga', 'enums']
    },
    {
      id: 'strategy',
      title: 'Strategy',
      level: 1,
      tags: ['gof', 'behavioral', 'algorithms', 'polymorphism'],
      summary: 'Define a family of algorithms, encapsulate each one, and make them interchangeable. The client chooses or receives a strategy and delegates the work to it.',
      points: [
        '**Participants**: Strategy (interface), ConcreteStrategies, Context (uses a strategy).',
        'Replaces conditionals that select an algorithm, and supports the Open/Closed Principle.',
        'In C#, a strategy can be as small as a `Func<T, TResult>` delegate.',
        'Pick strategies with DI (keyed services or a dictionary of implementations) or pass them as parameters.'
      ],
      use: ['You have several ways to do the same thing (pricing, shipping, sorting, compression) and want to switch between them.', 'Algorithm variants should be testable in isolation.'],
      avoid: ['There is only one algorithm and no foreseeable variation.'],
      code: [{ src: c`
public interface IDiscountStrategy
{
    decimal Apply(decimal subtotal, Customer customer);
}

public sealed class NoDiscount : IDiscountStrategy { public decimal Apply(decimal s, Customer c) => s; }
public sealed class LoyaltyDiscount : IDiscountStrategy { public decimal Apply(decimal s, Customer c) => s * (c.Years >= 5 ? 0.85m : 0.95m); }
public sealed class BlackFridayDiscount : IDiscountStrategy { public decimal Apply(decimal s, Customer c) => s > 100 ? s - 30 : s; }

public sealed class Checkout(IDiscountStrategy discount)       // context
{
    public decimal Total(Cart cart, Customer customer) => discount.Apply(cart.Subtotal, customer);
}

// Choose at run time
IDiscountStrategy strategy = DateTime.UtcNow is { Month: 11, Day: >= 24 and <= 30 }
    ? new BlackFridayDiscount()
    : customer.IsMember ? new LoyaltyDiscount() : new NoDiscount();

var total = new Checkout(strategy).Total(cart, customer);

// The lightweight version: a delegate
Func<IEnumerable<Product>, IEnumerable<Product>> sort = byPrice
    ? ps => ps.OrderBy(p => p.Price)
    : ps => ps.OrderBy(p => p.Name);
` }],
      real: '`IComparer<T>` passed to `List.Sort`, `IEqualityComparer<T>` for dictionaries, `StringComparer`, LINQ key selectors, ASP.NET Core authentication handlers and EF Core value converters are strategies.',
      qa: [['What is the simplest way to implement Strategy in C#?', 'Pass a delegate such as Func<T, TResult> (or an interface implementation) to the code that needs the algorithm, instead of switching on a type or flag inside it.']],
      related: ['ocp', 'state', 'bridge', 'template-method', 'delegates-lambdas']
    },
    {
      id: 'template-method',
      title: 'Template Method',
      level: 2,
      tags: ['gof', 'behavioral', 'inheritance', 'hooks'],
      summary: 'Define the skeleton of an algorithm in a base class method and let subclasses override specific steps without changing the overall structure.',
      points: [
        '**Participants**: AbstractClass (the template method plus abstract or virtual steps), ConcreteClass (implements steps).',
        '"Hooks" are virtual steps with default behaviour that subclasses may override.',
        'Uses inheritance; Strategy achieves similar flexibility with composition.',
        'Make the template method non-virtual (and the class abstract) so the sequence cannot be broken.'
      ],
      use: ['Several classes share the same workflow but differ in a few steps.', 'You are building a framework base class with extension points.'],
      avoid: ['The variation is a whole algorithm; Strategy is more flexible.', 'Deep inheritance would follow from it.'],
      code: [{ src: c`
public abstract class DataImporter<TRow>
{
    // Template method: the fixed sequence
    public async Task<ImportReport> ImportAsync(Stream input, CancellationToken ct)
    {
        var rows = await ParseAsync(input, ct);
        var valid = rows.Where(Validate).ToList();
        foreach (var batch in valid.Chunk(500)) await SaveAsync(batch, ct);
        await OnCompletedAsync(valid.Count, ct);                       // hook
        return new ImportReport(rows.Count, valid.Count);
    }

    protected abstract Task<List<TRow>> ParseAsync(Stream input, CancellationToken ct);
    protected abstract bool Validate(TRow row);
    protected abstract Task SaveAsync(IReadOnlyList<TRow> batch, CancellationToken ct);
    protected virtual Task OnCompletedAsync(int imported, CancellationToken ct) => Task.CompletedTask;
}

public sealed class ProductCsvImporter(ShopDb db) : DataImporter<ProductRow>
{
    protected override async Task<List<ProductRow>> ParseAsync(Stream input, CancellationToken ct)
    {
        using var reader = new StreamReader(input);
        using var csv = new CsvReader(reader, CultureInfo.InvariantCulture);
        return await csv.GetRecordsAsync<ProductRow>(ct).ToListAsync(ct);
    }

    protected override bool Validate(ProductRow row) => !string.IsNullOrWhiteSpace(row.Sku) && row.Price > 0;

    protected override async Task SaveAsync(IReadOnlyList<ProductRow> batch, CancellationToken ct)
    {
        db.Products.AddRange(batch.Select(r => new Product { Name = r.Name, Price = r.Price }));
        await db.SaveChangesAsync(ct);
    }
}
` }],
      real: '`BackgroundService` (you override `ExecuteAsync`), `Stream` (override `Read`/`Write`), `DbContext.OnModelCreating`, `JsonConverter<T>` and `AuthenticationHandler<T>.HandleAuthenticateAsync` are template methods.',
      qa: [['What is a hook in the Template Method pattern?', 'A virtual step with a default (often empty) implementation that subclasses may override to extend the algorithm at a specific point.']],
      related: ['strategy', 'factory-method', 'inheritance']
    },
    {
      id: 'visitor',
      title: 'Visitor',
      level: 3,
      tags: ['gof', 'behavioral', 'double dispatch'],
      summary: 'Represent an operation to be performed on the elements of an object structure. Visitor lets you add new operations without changing the element classes, using double dispatch.',
      points: [
        '**Participants**: Visitor (a `Visit` method per element type), ConcreteVisitor (one operation), Element (`Accept(visitor)`), ObjectStructure.',
        'Adding a new operation is easy (a new visitor); adding a new element type means changing every visitor.',
        'Modern C# pattern matching over a sealed hierarchy (switch expressions) often replaces Visitor for simple cases.',
        'Roslyn syntax walkers and expression visitors are the best-known .NET visitors.'
      ],
      use: ['The element hierarchy is stable but you keep adding operations (export, validate, price, render).', 'Operations need type-specific behaviour across a composite structure.'],
      avoid: ['Element types change often.', 'A switch expression over a small closed set of types is clearer.'],
      code: [{ name: 'Visitor.cs', src: c`
public interface IDocumentVisitor<out T>
{
    T Visit(Heading heading);
    T Visit(Paragraph paragraph);
    T Visit(Table table);
}

public abstract record DocumentNode { public abstract T Accept<T>(IDocumentVisitor<T> visitor); }

public sealed record Heading(int Level, string Text) : DocumentNode
{
    public override T Accept<T>(IDocumentVisitor<T> visitor) => visitor.Visit(this);
}
public sealed record Paragraph(string Text) : DocumentNode
{
    public override T Accept<T>(IDocumentVisitor<T> visitor) => visitor.Visit(this);
}
public sealed record Table(IReadOnlyList<string> Header, IReadOnlyList<string[]> Rows) : DocumentNode
{
    public override T Accept<T>(IDocumentVisitor<T> visitor) => visitor.Visit(this);
}

public sealed class HtmlExporter : IDocumentVisitor<string>
{
    public string Visit(Heading h) => $"<h{h.Level}>{WebUtility.HtmlEncode(h.Text)}</h{h.Level}>";
    public string Visit(Paragraph p) => $"<p>{WebUtility.HtmlEncode(p.Text)}</p>";
    public string Visit(Table t) =>
        "<table><tr>" + string.Concat(t.Header.Select(c => $"<th>{WebUtility.HtmlEncode(c)}</th>")) + "</tr>"
        + string.Concat(t.Rows.Select(r => "<tr>" + string.Concat(r.Select(c => $"<td>{WebUtility.HtmlEncode(c)}</td>")) + "</tr>"))
        + "</table>";
}

public sealed class WordCounter : IDocumentVisitor<int>     // new operation, no change to the nodes
{
    public int Visit(Heading h) => Count(h.Text);
    public int Visit(Paragraph p) => Count(p.Text);
    public int Visit(Table t) => t.Rows.Sum(row => row.Sum(cell => Count(cell)));
    private static int Count(string text) => text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Length;
}

List<DocumentNode> confirmation =
[
    new Heading(1, "Order ORD-00001042"),
    new Paragraph("Thank you for your order. Your coffee ships today."),
    new Table(["Item", "Qty", "Price"], [["Ethiopia 1 kg", "2", "37.80"], ["Filters x100", "1", "5.50"]])
];
string html = string.Concat(confirmation.Select(node => node.Accept(new HtmlExporter())));
int words = confirmation.Sum(node => node.Accept(new WordCounter()));
` }, { name: 'Pattern matching.cs', src: c`
// The modern alternative for a small, closed hierarchy: one switch per operation
static string ToMarkdown(DocumentNode node) => node switch
{
    Heading h => $"{new string('#', h.Level)} {h.Text}",
    Paragraph p => p.Text,
    Table t => $"| {string.Join(" | ", t.Header)} |\n|{string.Concat(t.Header.Select(_ => " --- |"))}\n"
             + string.Join('\n', t.Rows.Select(r => $"| {string.Join(" | ", r)} |")),
    _ => throw new NotSupportedException(node.GetType().Name)
};
` }],
      real: '`ExpressionVisitor` (used by LINQ providers to rewrite expression trees), Roslyn\'s `CSharpSyntaxWalker` and `CSharpSyntaxRewriter`, and `JsonNode` processing are visitors.',
      qa: [['What is double dispatch in the Visitor pattern?', 'The operation chosen depends on two run-time types: element.Accept(visitor) dispatches on the element type, which then calls visitor.Visit(this), dispatching on the visitor type.']],
      related: ['composite', 'interpreter', 'expression-trees', 'pattern-matching']
    }
  ]
});
