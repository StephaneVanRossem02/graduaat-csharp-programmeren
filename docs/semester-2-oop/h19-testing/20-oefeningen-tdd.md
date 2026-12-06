---
hide_table_of_contents: true
---

# Oefeningen TDD

## Oefening: Bowling Game kata

In deze oefening schrijf je met **Test Driven Development** een programma dat de score van een volledig spelletje bowling berekent. Zo'n oefening die je stap voor stap opbouwt, noemen programmeurs een **coding kata**. Deze kata (de *Bowling Game kata*) komt van Robert C. Martin ("Uncle Bob").

Je volgt telkens dezelfde cyclus:

| | Wat doe je? |
|---|---|
| 🔴 **Red** | Schrijf één nieuwe test. Voer hem uit en kijk hoe hij **faalt**. Niet compileren telt ook als falen. |
| 🟢 **Green** | Schrijf **zo weinig mogelijk** code om de test te doen slagen. Mooi hoeft nog niet. |
| 🔵 **Refactor** | Ruim je code (én je tests) op. Na elke kleine wijziging voer je **alle** tests opnieuw uit. |

:::tip Werkwijze
- Volg de stappen in volgorde en sla er geen over, ook al "zie" je de oplossing al.
- Voer na elke stap **alle** tests uit (Test Explorer: *Run All Tests*, `Ctrl+R, A`).
- Zit je vast? Klik dan pas op de 💡 **Hint**. Probeer het eerst zelf.
:::

## Stap 0: Voorbereiding

### Bekijk eerst de video

Bekijk eerst de video **TDD Basics with C#** van Jeremy Clark op de pagina [Test Driven Development](./18-test-driven-development.md) en doe mee. Daar zie je de red-green-refactor-cyclus met een eenvoudiger voorbeeld (FizzBuzz). Daarna begin je aan deze kata.

### De puntentelling van bowling

Je berekent enkel de **eindscore** van een spel, niet de tussenstand na elke worp.

| Begrip | Betekenis | Score van dat frame |
|---|---|---|
| **Frame** | Een spel heeft **10 frames**. Per frame mag je **2 keer** werpen om de 10 kegels om te gooien. | het aantal omgegooide kegels |
| **Spare** ( / ) | Je gooit alle 10 kegels om in **2 worpen** (bv. 5 en 5). | 10 + de kegels van de **volgende worp** |
| **Strike** ( X ) | Je gooit alle 10 kegels om met de **eerste worp**. Het frame is dan meteen gedaan. | 10 + de kegels van de **volgende twee worpen** |
| **10de frame** | Gooi je daar een spare, dan krijg je 1 extra worp. Gooi je een strike, dan krijg je er 2. Die extra worpen tellen enkel als bonus. | |

Een spel heeft dus minstens 11 worpen (9 strikes en een 10de frame zonder spare of strike) en maximaal 21 worpen (een spare in het 10de frame). Het perfecte spel (alleen strikes) heeft 12 worpen.

Wil je het nog eens nalezen of nagaan of je score klopt?

- [Puntentelling bowling (Engels)](https://www.myactivesg.com/Sports/Bowling/How-To-Play/Bowling-Rules/How-are-points-determined-in-bowling)
- [Scorecalculator bowling](https://www.sportcalculators.com/bowling-score-calculator)
- [Leren bowlen (video)](https://www.youtube.com/watch?v=CACAmH4r1fw)

### NUnit in plaats van MSTest

De video en deze kata gebruiken het testframework **NUnit** in plaats van MSTest. Het werkt hetzelfde, enkel de namen verschillen:

| MSTest (cursus) | NUnit (kata) |
|---|---|
| `[TestClass]` | `[TestFixture]` (mag je weglaten) |
| `[TestMethod]` | `[Test]` |
| `[TestInitialize]` | `[SetUp]` |
| `[TestCleanup]` | `[TearDown]` |
| `[DataRow(2, 3)]` | `[TestCase(2, 3)]` |
| `Assert.AreEqual(expected, actual)` | `Assert.That(actual, Is.EqualTo(expected))` |
| `Assert.IsTrue(condition)` | `Assert.That(condition, Is.True)` |
| `Assert.Throws<T>(() => ...)` | `Assert.Throws<T>(() => ...)` (hetzelfde!) |

:::warning NUnit 4: `Assert.AreEqual` bestaat niet meer
Een nieuw NUnit-project in Visual Studio gebruikt **NUnit 4**. Daarin bestaat `Assert.AreEqual` niet meer: je krijgt een rode kronkellijn. Je hebt twee mogelijkheden:

- de nieuwe schrijfwijze (aangeraden): `Assert.That(game.Score, Is.EqualTo(0));`
- de oude schrijfwijze via `ClassicAssert`: `ClassicAssert.AreEqual(0, game.Score);` (met `using NUnit.Framework.Legacy;`)

Let op de volgorde bij `Assert.That`: eerst de **echte** waarde, dan wat je **verwacht**.

In de video zie je nog `Assert.AreEqual`, want die is gemaakt met een oudere NUnit-versie.
:::

## Stap 1: De eerste test

### Stap 1.1 🔴 Een BowlingGame aanmaken

Maak een nieuwe solution met:

- een **Console App** met de naam `BowlingGameScore`
- een **NUnit Test Project** met de naam `BowlingGameTests`

Voeg in `BowlingGameTests` een **Project Reference** naar `BowlingGameScore` toe (rechtsklik op *Dependencies* > *Add Project Reference*), zoals je bij MSTest deed.

Zet bovenaan je testklasse `using BowlingGameScore;` en probeer in de methode `Test1` een instantie van de klasse `BowlingGame` te maken.

![](/img/img-3245.png)

`BowlingGame` bestaat nog niet, dus je code compileert niet. Dat is je eerste **rode** test. Volgens de tweede wet van TDD mag je niet meer test schrijven dan nodig om hem te doen falen, en "niet compileren" telt als falen.

### Stap 1.2 🟢 De klasse BowlingGame

Maak de test groen. Schrijf **niet meer** code dan nodig: een lege klasse volstaat.

<details>
<summary>💡 Hint</summary>

Voeg in het project `BowlingGameScore` een klasse `BowlingGame` toe. Vergeet niet ze `public` te maken: de test staat in een ander project.

```csharp
namespace BowlingGameScore
{
    public class BowlingGame
    {
    }
}
```

</details>

## Stap 2: Een gutter game

Een *gutter game* is een spel waarin je bal **elke keer** in de goot belandt: 20 worpen, telkens 0 kegels. De score is dan 0.

### Stap 2.1 🔴 De test When_Roll_GutterGame_Returns_0

Schrijf de test `When_Roll_GutterGame_Returns_0()`:

1. **Arrange**: maak een `BowlingGame`-object.
2. **Act**: roep in een `for`-lus **20 keer** de methode `Roll(0)` op. Die methode bestaat nog niet.
3. **Assert**: vergelijk de property `Score` (bestaat ook nog niet) met de verwachte waarde 0.

De test faalt: hij compileert niet.

<details>
<summary>💡 Hint</summary>

```csharp
[Test]
public void When_Roll_GutterGame_Returns_0()
{
    // Arrange
    var game = new BowlingGame();

    // Act
    for (int i = 0; i < 20; i++)
    {
        game.Roll(0);
    }

    // Assert
    Assert.That(game.Score, Is.EqualTo(0));
}
```

</details>

### Stap 2.2 🟢 Roll en Score

Zorg dat de test slaagt. Maak:

- een methode `Roll` met één `int`-parameter: het aantal kegels dat je omgooit
- een property `Score` die de score teruggeeft

Je moet er **enkel** voor zorgen dat deze test slaagt. Een lege `Roll` is dus voorlopig goed genoeg.

<details>
<summary>💡 Hint</summary>

```csharp
public class BowlingGame
{
    public int Score { get; set; }

    public void Roll(int pins)
    {
    }
}
```

Dat voelt als valsspelen, en dat klopt ook. Maar de test vraagt nog niet meer. De volgende test dwingt je om `Roll` echt uit te werken.

</details>

### Stap 2.3 🔵 Refactor: Test1 schrappen

De eerste test (`Test1`) zit volledig in de tweede: daar maak je ook een `BowlingGame`. Verwijder `Test1`. Voer de tests opnieuw uit en controleer dat alles groen is.

## Stap 3: Allemaal enen

Nu gooi je bij **elke** worp precies 1 kegel om: 20 worpen van 1. De score is dan 20.

### Stap 3.1 🔴 De test When_Roll_AllOnes_Returns_20

Schrijf de test `When_Roll_AllOnes_Returns_20()`. Hij lijkt erg op de vorige test: 20 keer `Roll(1)` en de verwachte score is 20.

De test faalt: de score blijft 0 omdat `Roll` niets doet.

### Stap 3.2 🟢 Kegels optellen

Verbeter `Roll` zodat bij elke worp het aantal omgegooide kegels bij de score komt.

<details>
<summary>💡 Hint</summary>

```csharp
public void Roll(int pins)
{
    Score += pins;
}
```

</details>

### Stap 3.3 🔵 Refactor: setter, SetUp en RollMany

Hier refactor je in drie kleine stappen. Voer na **elke** stap de tests uit.

1. **Private setter.** Alleen `BowlingGame` zelf mag de score aanpassen. Maak de setter van `Score` dus `private`.
2. **`[SetUp]`.** In elke test maak je een nieuw `BowlingGame`. Dat haal je weg met `[SetUp]`, de NUnit-versie van `[TestInitialize]` (zie [TestInitialize en DataRows](./8-testinitialize-en-datarows.md)). Die methode wordt **voor elke test** opnieuw uitgevoerd, dus elke test krijgt een nieuw spel.
3. **`RollMany`.** Je hebt twee bijna identieke `for`-lussen. Vervang ze door een private hulpmethode `RollMany(int rolls, int pins)` in je **testklasse**: `rolls` is het aantal worpen, `pins` het aantal kegels per worp.

<details>
<summary>💡 Hint</summary>

```csharp
public class BowlingGameTests
{
    private BowlingGame game;

    [SetUp]
    public void Setup()
    {
        game = new BowlingGame();
    }

    private void RollMany(int rolls, int pins)
    {
        for (int i = 0; i < rolls; i++)
        {
            game.Roll(pins);
        }
    }

    [Test]
    public void When_Roll_GutterGame_Returns_0()
    {
        RollMany(20, 0);
        Assert.That(game.Score, Is.EqualTo(0));
    }

    [Test]
    public void When_Roll_AllOnes_Returns_20()
    {
        RollMany(20, 1);
        Assert.That(game.Score, Is.EqualTo(20));
    }
}
```

</details>

## Stap 4: Een spare

Tijd voor de eerste bonus. Testvoorbeeld:

| Worp | 1 | 2 | 3 | 4 tot en met 20 |
|---|---|---|---|---|
| Kegels | 5 | 5 | 3 | 0 |

- Frame 1 is een **spare** (5 + 5): 10 + de volgende worp (3) = **13**
- Frame 2: 3 + 0 = **3**
- Totaal: **16**

### Stap 4.1 🔴 De test When_Roll_SpareAndThree_Returns_16

Schrijf de test `When_Roll_SpareAndThree_Returns_16()`. Hoeveel nullen moet je nog gooien om aan 20 worpen te komen?

De test faalt: je krijgt 13 in plaats van 16. De bonus ontbreekt.

<details>
<summary>💡 Hint</summary>

```csharp
[Test]
public void When_Roll_SpareAndThree_Returns_16()
{
    game.Roll(5);
    game.Roll(5);   // spare
    game.Roll(3);
    RollMany(17, 0);
    Assert.That(game.Score, Is.EqualTo(16));
}
```

</details>

### Stap 4.2 🤔 Waarom lukt dit niet in Roll?

Probeer eens (op papier) om de spare-bonus in `Roll` te berekenen. Je loopt meteen vast:

- `Roll` ziet maar **één worp tegelijk**. Om te weten of de vorige twee worpen een spare waren, moet je **vorige worpen onthouden**.
- Je weet niet waar een **frame** begint. Is `5, 5` een spare, of is het de tweede worp van frame 1 en de eerste worp van frame 2?

Het ontwerp is niet goed genoeg voor deze test. In TDD los je dat zo op:

1. Zet de nieuwe test tijdelijk uit, zodat je weer op groen staat. Zet er `[Ignore("Eerst refactoren")]` boven (onder `[Test]`).
2. **Refactor** je code (stap 4.3) terwijl alle andere tests groen blijven.
3. Zet de test daarna weer aan (stap 4.4).

:::info Waarom eerst terug naar groen?
Refactoren doe je **enkel als alle tests groen zijn**. Zo weet je zeker dat je refactoring niets kapotmaakt. Met een rode test erbij weet je niet of een fout van je refactoring komt of van de ontbrekende spare.
:::

### Stap 4.3 🔵 Refactor: worpen onthouden en per frame tellen

Pas `BowlingGame` aan:

- `Roll` **berekent niets meer**. Het bewaart enkel elke worp in een array `rolls` (maximaal 21 worpen) en houdt bij hoeveel worpen er al zijn (`currentRoll`).
- `Score` krijgt een getter **zonder setter**. Die rekent de score pas uit als je erom vraagt: per **frame** (10 keer) telt hij de twee worpen van dat frame op.

Probeer het eerst zelf. Voer daarna de tests uit: gutter game en allemaal enen moeten nog altijd slagen (de spare-test staat op *Ignore*).

<details>
<summary>💡 Hint</summary>

```csharp
public class BowlingGame
{
    private int[] rolls = new int[21];  // pins per roll (max 21 rolls in a game)
    private int currentRoll = 0;        // number of rolls so far

    public int Score
    {
        get
        {
            int score = 0;
            int rollIndex = 0;                         // first roll of the current frame
            for (int frame = 0; frame < 10; frame++)   // loop over the 10 frames
            {
                score += rolls[rollIndex] + rolls[rollIndex + 1];
                rollIndex += 2;                        // a frame has 2 rolls
            }
            return score;
        }
    }

    public void Roll(int pins)
    {
        rolls[currentRoll] = pins;
        currentRoll++;
    }
}
```

Let op het verschil tussen `frame` en `rollIndex`: `frame` telt de frames (0 tot 9), `rollIndex` wijst naar de **eerste worp** van het huidige frame in de array.

</details>

### Stap 4.4 🟢 De spare-bonus

Haal `[Ignore]` weg: de test is weer rood. Maak hem nu groen.

Binnen de lus in `Score` weet je nu waar een frame begint. Wat moet je nagaan om te weten of een frame een spare is? En welke worp is dan de bonus?

<details>
<summary>💡 Hint 1</summary>

Een frame is een spare als `rolls[rollIndex] + rolls[rollIndex + 1] == 10`. De bonus is de eerste worp van het **volgende** frame: `rolls[rollIndex + 2]`.

</details>

<details>
<summary>💡 Hint 2 (de oplossing)</summary>

```csharp
for (int frame = 0; frame < 10; frame++)
{
    if (rolls[rollIndex] + rolls[rollIndex + 1] == 10)   // spare
    {
        score += 10 + rolls[rollIndex + 2];
    }
    else
    {
        score += rolls[rollIndex] + rolls[rollIndex + 1];
    }
    rollIndex += 2;
}
```

</details>

### Stap 4.5 🔵 Refactor: leesbare namen

De code werkt, maar `rolls[rollIndex] + rolls[rollIndex + 1] == 10` vertelt niet meteen *wat* je nagaat. Maak drie kleine private methoden in `BowlingGame` en gebruik ze in `Score`:

| Methode | Geeft terug |
|---|---|
| `bool IsSpare(int rollIndex)` | `true` als de twee worpen van dit frame samen 10 zijn |
| `int GetSpareScore(int rollIndex)` | de score van een spare-frame: beide worpen + de volgende worp |
| `int GetStandardScore(int rollIndex)` | de som van de twee worpen van dit frame |

Doe ook iets in je **testklasse**: maak een hulpmethode `RollSpare()` die twee keer 5 gooit. Zo leest je test als een verhaal.

Vergeet niet na elke wijziging te testen.

<details>
<summary>💡 Hint</summary>

In `BowlingGame`:

```csharp
for (int frame = 0; frame < 10; frame++)
{
    if (IsSpare(rollIndex))
    {
        score += GetSpareScore(rollIndex);
    }
    else
    {
        score += GetStandardScore(rollIndex);
    }
    rollIndex += 2;
}
```

```csharp
private bool IsSpare(int rollIndex)
{
    return rolls[rollIndex] + rolls[rollIndex + 1] == 10;
}

private int GetSpareScore(int rollIndex)
{
    return rolls[rollIndex] + rolls[rollIndex + 1] + rolls[rollIndex + 2];
}

private int GetStandardScore(int rollIndex)
{
    return rolls[rollIndex] + rolls[rollIndex + 1];
}
```

In de testklasse:

```csharp
private void RollSpare()
{
    game.Roll(5);
    game.Roll(5);
}

[Test]
public void When_Roll_SpareAndThree_Returns_16()
{
    RollSpare();
    game.Roll(3);
    RollMany(17, 0);
    Assert.That(game.Score, Is.EqualTo(16));
}
```

</details>

## Stap 5: Een strike

Testvoorbeeld:

| Worp | 1 | 2 | 3 | 4 tot en met 19 |
|---|---|---|---|---|
| Kegels | 10 | 3 | 4 | 0 |

- Frame 1 is een **strike**: 10 + de volgende twee worpen (3 + 4) = **17**
- Frame 2: 3 + 4 = **7**
- Totaal: **24**

Let op: na een strike is het frame **meteen gedaan**. Frame 1 heeft dus maar **één** worp. Daarom zijn er hier maar **19** worpen in plaats van 20.

### Stap 5.1 🔴 De test When_Roll_StrikeThreeFour_Returns_24

Schrijf de test `When_Roll_StrikeThreeFour_Returns_24()`. Hoeveel nullen moet je na 10, 3, 4 nog gooien?

Voer de test uit. Hij faalt: je krijgt 17. Begrijp je waarom? Kijk naar wat `Score` doet met de eerste twee worpen (10 en 3).

<details>
<summary>💡 Hint</summary>

```csharp
[Test]
public void When_Roll_StrikeThreeFour_Returns_24()
{
    game.Roll(10);   // strike
    game.Roll(3);
    game.Roll(4);
    RollMany(16, 0);
    Assert.That(game.Score, Is.EqualTo(24));
}
```

`Score` neemt nu altijd twee worpen per frame. Frame 1 wordt dus `10 + 3`. Dat is meer dan 10 en geen spare: score 13. Frame 2 begint dan bij de 4 in plaats van bij de 3.

</details>

### Stap 5.2 🟢 De strike-bonus

Maak de test groen. Je hebt twee dingen nodig:

1. Nagaan of een frame een strike is, **vóór** je op een spare test.
2. Bij een strike de juiste bonus tellen **én** `rollIndex` maar met **1** laten opschuiven, want een strike-frame heeft maar één worp.

Dat tweede punt is het belangrijkste inzicht van deze stap.

<details>
<summary>💡 Hint 1</summary>

- Een strike: `rolls[rollIndex] == 10`
- De bonus van een strike: `rolls[rollIndex + 1] + rolls[rollIndex + 2]`
- Daarna: `rollIndex += 1;` in plaats van `+= 2`

Omdat `rollIndex` nu niet altijd met 2 opschuift, moet `rollIndex += 2` in elke tak apart staan.

</details>

<details>
<summary>💡 Hint 2 (de oplossing)</summary>

```csharp
for (int frame = 0; frame < 10; frame++)
{
    if (rolls[rollIndex] == 10)   // strike
    {
        score += 10 + rolls[rollIndex + 1] + rolls[rollIndex + 2];
        rollIndex += 1;           // a strike frame has only 1 roll
    }
    else if (IsSpare(rollIndex))
    {
        score += GetSpareScore(rollIndex);
        rollIndex += 2;
    }
    else
    {
        score += GetStandardScore(rollIndex);
        rollIndex += 2;
    }
}
```

</details>

### Stap 5.3 🔵 Refactor: IsStrike, GetStrikeScore en RollStrike

Doe hetzelfde als in stap 4.5:

- in `BowlingGame`: `bool IsStrike(int rollIndex)` en `int GetStrikeScore(int rollIndex)` (10 + de volgende twee worpen)
- in de testklasse: `RollStrike()`, die één keer 10 gooit

<details>
<summary>💡 Hint</summary>

```csharp
private bool IsStrike(int rollIndex)
{
    return rolls[rollIndex] == 10;
}

private int GetStrikeScore(int rollIndex)
{
    return rolls[rollIndex] + rolls[rollIndex + 1] + rolls[rollIndex + 2];
}
```

```csharp
private void RollStrike()
{
    game.Roll(10);
}
```

</details>

## Stap 6: Het perfecte spel

Het perfecte spel: **alleen strikes**. Dat zijn 10 frames met telkens één strike, plus 2 bonusworpen in het 10de frame (ook strikes). De score is **300**.

### Stap 6.1 🔴/🟢 De test When_Roll_PerfectGame_Returns_300

Schrijf de test `When_Roll_PerfectGame_Returns_300()`. Hoeveel worpen gooi je in totaal?

Voer hem uit. Moet je je code nog aanpassen?

<details>
<summary>💡 Hint</summary>

```csharp
[Test]
public void When_Roll_PerfectGame_Returns_300()
{
    RollMany(12, 10);
    Assert.That(game.Score, Is.EqualTo(300));
}
```

De test slaagt **meteen**. Dat mag: hij bevestigt dat je code ook de bonusworpen van het 10de frame goed afhandelt. De lus in `Score` telt maar 10 frames. De 2 extra worpen tellen dus enkel als bonus van frame 10, en niet als frame 11 en 12.

Is een test die meteen groen is wel TDD? Strikt genomen schrijf je in TDD eerst een falende test. Maar een test voor een belangrijk randgeval is altijd waardevol. Wil je zeker zijn dat hij écht iets test, verander dan even 300 in 301 en kijk of hij faalt.

</details>

## Stap 7: Extra

Klaar? Schrijf nog deze tests. Ze zouden meteen moeten slagen. Doet er eentje dat niet, dan heb je een bug gevonden!

| Test | Worpen | Verwachte score |
|---|---|---|
| `When_Roll_AllSpares_Returns_150` | 21 keer 5 (de laatste is de bonusworp) | 150 |
| `When_Roll_NineAndMissEveryFrame_Returns_90` | 10 keer: 9 en 0 | 90 |
| `When_Roll_RealGame_Returns_167` | 10, 7, 3, 9, 0, 10, 0, 8, 8, 2, 0, 6, 10, 10, 10, 8, 1 | 167 |

Tip: schrijf de echte worpen in een array en gooi ze met een `foreach`. Of gebruik `[TestCase]` (de NUnit-versie van `[DataRow]`).

### Extra uitdaging: ongeldige worpen 🔴🟢🔵

Wat moet er gebeuren met `game.Roll(11)` of `game.Roll(-1)`? Schrijf eerst een test die verwacht dat `Roll` dan een `ArgumentOutOfRangeException` werpt (`Assert.Throws` werkt in NUnit net zoals in MSTest, zie [Exception testing](./10-exception-testing.md)). Maak de test daarna groen.

## Eindcontrole

Vergelijk je eindresultaat pas als alles groen is.

<details>
<summary>✅ De volledige BowlingGame</summary>

```csharp
namespace BowlingGameScore
{
    public class BowlingGame
    {
        private int[] rolls = new int[21];  // pins per roll (max 21 rolls in a game)
        private int currentRoll = 0;        // number of rolls so far

        public int Score
        {
            get
            {
                int score = 0;
                int rollIndex = 0;          // first roll of the current frame
                for (int frame = 0; frame < 10; frame++)
                {
                    if (IsStrike(rollIndex))
                    {
                        score += GetStrikeScore(rollIndex);
                        rollIndex += 1;
                    }
                    else if (IsSpare(rollIndex))
                    {
                        score += GetSpareScore(rollIndex);
                        rollIndex += 2;
                    }
                    else
                    {
                        score += GetStandardScore(rollIndex);
                        rollIndex += 2;
                    }
                }
                return score;
            }
        }

        public void Roll(int pins)
        {
            rolls[currentRoll] = pins;
            currentRoll++;
        }

        private bool IsStrike(int rollIndex)
        {
            return rolls[rollIndex] == 10;
        }

        private bool IsSpare(int rollIndex)
        {
            return rolls[rollIndex] + rolls[rollIndex + 1] == 10;
        }

        private int GetStrikeScore(int rollIndex)
        {
            return rolls[rollIndex] + rolls[rollIndex + 1] + rolls[rollIndex + 2];
        }

        private int GetSpareScore(int rollIndex)
        {
            return rolls[rollIndex] + rolls[rollIndex + 1] + rolls[rollIndex + 2];
        }

        private int GetStandardScore(int rollIndex)
        {
            return rolls[rollIndex] + rolls[rollIndex + 1];
        }
    }
}
```

</details>

<details>
<summary>✅ De volledige testklasse</summary>

```csharp
using BowlingGameScore;

namespace BowlingGameTests
{
    public class BowlingGameTests
    {
        private BowlingGame game;

        [SetUp]
        public void Setup()
        {
            game = new BowlingGame();
        }

        private void RollMany(int rolls, int pins)
        {
            for (int i = 0; i < rolls; i++)
            {
                game.Roll(pins);
            }
        }

        private void RollSpare()
        {
            game.Roll(5);
            game.Roll(5);
        }

        private void RollStrike()
        {
            game.Roll(10);
        }

        [Test]
        public void When_Roll_GutterGame_Returns_0()
        {
            RollMany(20, 0);
            Assert.That(game.Score, Is.EqualTo(0));
        }

        [Test]
        public void When_Roll_AllOnes_Returns_20()
        {
            RollMany(20, 1);
            Assert.That(game.Score, Is.EqualTo(20));
        }

        [Test]
        public void When_Roll_SpareAndThree_Returns_16()
        {
            RollSpare();
            game.Roll(3);
            RollMany(17, 0);
            Assert.That(game.Score, Is.EqualTo(16));
        }

        [Test]
        public void When_Roll_StrikeThreeFour_Returns_24()
        {
            RollStrike();
            game.Roll(3);
            game.Roll(4);
            RollMany(16, 0);
            Assert.That(game.Score, Is.EqualTo(24));
        }

        [Test]
        public void When_Roll_PerfectGame_Returns_300()
        {
            RollMany(12, 10);
            Assert.That(game.Score, Is.EqualTo(300));
        }
    }
}
```

</details>
