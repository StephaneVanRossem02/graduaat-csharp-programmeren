# Schrijven van een unit test: AAA methode

Een unittest volgt een vast patroon. Dit helpt om structuur te houden in de unittests.

Hieronder zie je de triple-A structuur:

![](/img/img-3246.png)

| Stap | Wat doe je? | Voorbeeld |
|---|---|---|
| **Arrange** | Zet alles klaar: maak de objecten aan en kies de invoer en het verwachte resultaat. | `Calculator calculator = new Calculator();` |
| **Act** | Voer de code uit die je wil testen. Meestal is dat **één** methode-aanroep. | `int result = calculator.Sum(2, 3);` |
| **Assert** | Controleer of het resultaat is wat je verwacht. | `Assert.AreEqual(5, result);` |

Je vindt ook als alternatief SETUP, ACT, VERIFY of GIVEN, WHEN, THEN.

:::tip Een goede testnaam
Een testnaam mag lang zijn: hij moet zeggen **wat** je test, in **welke situatie** en wat je **verwacht**. Faalt de test, dan weet je meteen wat er mis is. Bijvoorbeeld:

- `SumTest` (kort, voor een eerste voorbeeld)
- `RateGuess_Returns_2_When_Guess_Is_Correct`
- `When_Roll_GutterGame_Returns_0`
:::

In het volgende voorbeeld zie je de drie stappen in een echte test.
