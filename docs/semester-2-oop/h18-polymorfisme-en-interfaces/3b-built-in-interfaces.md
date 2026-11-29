---
id: built-in-interfaces
---

# Built-in interfaces

Op de vorige pagina schreven we zelf interfaces, zoals `ICSVSerializable`. .NET bevat er zelf ook al heel wat. Die zijn handig, want als je zo'n bestaande interface implementeert in je eigen klasse, kan code die al bestaat (en die jouw klasse helemaal niet kent) plots met jouw objecten overweg.

Het bekendste voorbeeld is **sorteren**. Op deze pagina bekijken we twee interfaces die daarbij horen:

* `IComparable<T>`: de **standaardvolgorde** van een klasse
* `IComparer<T>`: een **andere volgorde**, die je apart vastlegt

## Het probleem: `Sort` weet niet hoe

Een lijst met getallen of strings sorteren is geen probleem:

```csharp
List<string> names = new List<string>() { "Mieke", "Ahmed", "Said", "Anna" };
names.Sort();
// Ahmed, Anna, Mieke, Said
```

Maar wat als we een lijst met eigen objecten willen sorteren?

```csharp
class Person
{
    private string name;

    public string Name {
        get {
            return this.name;
        }
        set {
            this.name = value;
        }
    }

    public Person(string name) {
        this.Name = name;
    }

    public override string ToString() {
        return this.Name;
    }
}
```

```csharp
List<Person> people = new List<Person>() {
    new Person("Mieke"),
    new Person("Ahmed"),
    new Person("Said"),
    new Person("Anna")
};
people.Sort(); // InvalidOperationException!
```

Dit crasht met een `InvalidOperationException`. Dat is logisch: `Sort` weet niet wanneer een `Person` "kleiner" is dan een andere `Person`. Op naam? Op leeftijd? Op lengte? Dat moeten wij vastleggen.

## IComparable\<T>: de standaardvolgorde

`Sort` zonder argumenten werkt voor elk type dat de interface `IComparable<T>` implementeert. Die interface staat al in .NET (in de namespace `System`) en ziet er zo uit:

```csharp
public interface IComparable<T>
{
    int CompareTo(T other);
}
```

Eén methode dus. `CompareTo` vergelijkt het huidige object (`this`) met een ander object (`other`) en geeft een getal terug:

| Resultaat van `CompareTo` | Betekenis                                   |
|---------------------------|---------------------------------------------|
| kleiner dan 0             | `this` komt **voor** `other`                |
| 0                         | `this` en `other` zijn even "groot"         |
| groter dan 0              | `this` komt **na** `other`                  |

:::info
Alleen het **teken** telt, niet de exacte waarde. -1 en -42 betekenen allebei "komt ervoor".
:::

`string` implementeert deze interface zelf ook al. Daarom werkte `names.Sort()` hierboven. Je kan `CompareTo` op strings ook zelf oproepen:

```csharp
Console.WriteLine("Anna".CompareTo("Said"));  // negatief: Anna komt voor Said
Console.WriteLine("Anna".CompareTo("Anna"));  // 0: gelijk
Console.WriteLine("Said".CompareTo("Anna"));  // positief: Said komt na Anna
```

### Person alfabetisch sorteren

We laten `Person` nu `IComparable<Person>` implementeren, zodat personen standaard alfabetisch op naam gesorteerd worden. Als we de tabel hierboven letterlijk uitschrijven, krijgen we zoiets:

```csharp
class Person : IComparable<Person>
{
    // veld, property, constructor en ToString zoals hierboven

    public int CompareTo(Person other) {
        int comparison = this.Name.CompareTo(other.Name);
        if (comparison < 0) {
            return -1; // this komt voor other
        }
        else if (comparison > 0) {
            return 1;  // this komt na other
        }
        else {
            return 0;  // even "groot"
        }
    }
}
```

Merk op dat de `if`-structuur eigenlijk niets doet: ze geeft gewoon hetzelfde teken terug als `this.Name.CompareTo(other.Name)`. Omdat `string` al weet hoe je alfabetisch vergelijkt, kunnen we het werk gewoon doorgeven:

```csharp
class Person : IComparable<Person>
{
    // veld, property, constructor en ToString zoals hierboven

    public int CompareTo(Person other) {
        return this.Name.CompareTo(other.Name);
    }
}
```

Nu werkt `Sort` wel:

```csharp
people.Sort();
foreach (Person person in people) {
    Console.WriteLine(person);
}
```

```text
Ahmed
Anna
Mieke
Said
```

:::tip
Dit is meteen een mooi voorbeeld van polymorfisme en losse koppeling: `List<T>.Sort` is geschreven lang voor jouw klasse `Person` bestond. `Sort` kent `Person` niet, het kent alleen `IComparable<T>`. Zolang je die interface implementeert, kan `Sort` met jouw objecten werken.
:::

:::info
Wat als `other` `null` is? De afspraak in .NET is dat `null` voor elk ander object komt. Wil je daar rekening mee houden, dan voeg je bovenaan `CompareTo` toe:

```csharp
if (other == null) {
    return 1; // this komt na null
}
```
:::

### Sorteren op meerdere properties

Stel dat `Person` ook een property `Age` (een `int`) heeft, en dat er twee personen "Jan" heten. Dan willen we bij dezelfde naam de jongste eerst. Het idee: vergelijk eerst op naam, en **alleen als die gelijk is (0)** vergelijk je op de volgende property.

```csharp
public int CompareTo(Person other) {
    int comparison = this.Name.CompareTo(other.Name);
    if (comparison != 0) {
        return comparison; // naam is verschillend, dat beslist
    }
    return this.Age.CompareTo(other.Age); // zelfde naam: leeftijd beslist
}
```

Ook `int` implementeert `IComparable<int>`, dus ook daar kunnen we gewoon `CompareTo` oproepen. Wil je nog een derde criterium, dan herhaal je hetzelfde patroon.

:::warning
`List<T>.Sort` is geen *stabiele* sortering: objecten waarvoor `CompareTo` 0 teruggeeft, kunnen na het sorteren in een willekeurige volgorde staan. Wil je een vaste volgorde, voeg dan een extra criterium toe zoals hierboven.
:::

## IComparer\<T>: een andere volgorde

Een klasse heeft maar één `CompareTo`-methode en dus maar één standaardvolgorde. Maar soms wil je personen ook eens van Z naar A tonen, of op leeftijd. Daarvoor dient `IComparer<T>` (in de namespace `System.Collections.Generic`):

```csharp
public interface IComparer<T>
{
    int Compare(T x, T y);
}
```

Het verschil met `IComparable<T>`:

* Je implementeert `IComparer<T>` **niet** in `Person` zelf, maar in een **aparte klasse**. Die klasse heeft maar één taak: twee personen vergelijken.
* `Compare` krijgt **twee** objecten binnen (`x` en `y`) in plaats van `this` en `other`.
* De betekenis van het resultaat is dezelfde: negatief als `x` voor `y` komt, 0 als ze gelijk zijn, positief als `x` na `y` komt.

### Person alfabetisch aflopend sorteren

```csharp
class PersonNameDescending : IComparer<Person>
{
    public int Compare(Person x, Person y) {
        return y.Name.CompareTo(x.Name);
    }
}
```

De truc zit in de volgorde: we vergelijken `y` met `x` in plaats van `x` met `y`. Daardoor draait het teken om en krijg je de omgekeerde volgorde.

Om deze volgorde te gebruiken, geef je een object van de comparer mee aan `Sort`:

```csharp
people.Sort(new PersonNameDescending());
foreach (Person person in people) {
    Console.WriteLine(person);
}
```

```text
Said
Mieke
Anna
Ahmed
```

Je kan zo veel comparers schrijven als je wil, bijvoorbeeld ook een `PersonByAge`. De klasse `Person` hoeft daarvoor niet aangepast te worden.

## Overzicht

|                          | `IComparable<T>`                  | `IComparer<T>`                        |
|--------------------------|-----------------------------------|---------------------------------------|
| Wat?                     | de standaardvolgorde              | een extra, alternatieve volgorde      |
| Waar implementeer je het? | in de klasse zelf (`Person`)      | in een aparte klasse                  |
| Methode                  | `int CompareTo(T other)`          | `int Compare(T x, T y)`               |
| Gebruik                  | `list.Sort()`                     | `list.Sort(new MyComparer())`         |
| Hoeveel per klasse?      | één                               | zo veel als je wil                    |
