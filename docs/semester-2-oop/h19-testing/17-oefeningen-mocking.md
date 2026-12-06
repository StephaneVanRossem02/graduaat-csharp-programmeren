---
hide_table_of_contents: true
---

# Oefeningen Mocking

## Oefening Weekend

Maak een console applicatie met onderstaande code, en een testproject met een project reference en het NuGet-pakket **Moq**.

```csharp
public class Greeter
{
    private IDateGetter dateGetter;

    public Greeter(IDateGetter dateGetter)
    {
        this.dateGetter = dateGetter;
    }

    public string GetMessage()
    {
        DateTime date = dateGetter.GetDate();
        if(date.DayOfWeek == DayOfWeek.Saturday || date.DayOfWeek == DayOfWeek.Sunday)
        {
            return "Party time...  it's the weekend!";
        }
        return "Work hard, the weekend is on its way...";
    }
}
```

```csharp
public interface IDateGetter
{
    DateTime GetDate();
}
```

```csharp
public class DateGetter : IDateGetter
{
    public DateTime GetDate()
    {
        return DateTime.Now;
    }
}
```

### Opdracht 1

Bekijk de code en analyseer wat deze doet. Wat zou er voor problemen kunnen zorgen mocht je een unittest schrijven om de `GetMessage` methode te testen?

### Opdracht 2

Schrijf unit tests om de methode `GetMessage` te testen. Je moet dus testen of je steeds de juiste boodschap zal terug krijgen afhankelijk of het een weekdag is of niet. Let op, je test moet je op eender welke dag van de week kunnen uitvoeren! 

:::info
Je zal dus gebruik moeten maken van Moq om je `IDateGetter` te mocken. Laat de mock een **vaste datum** teruggeven, bijvoorbeeld `new DateTime(2026, 12, 12)` (een zaterdag).

Let bij het vergelijken op de exacte tekst: in "Party time...  it's the weekend!" staan **twee** spaties na de puntjes.
:::