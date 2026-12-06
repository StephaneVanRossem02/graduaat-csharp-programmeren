# Assert

De `Assert` klasse bevat verschillende methoden om voorwaarden te testen in unit testen. Slaagt de voorwaarde niet, dan faalt de test.

![](/img/img-3227.png)

De figuur geeft een algemeen overzicht. In **MSTest** zien de belangrijkste er zo uit:

| Soort | Methode | Slaagt als ... |
|---|---|---|
| Gelijkheid | `Assert.AreEqual(expected, actual)` | de twee waarden gelijk zijn |
| | `Assert.AreNotEqual(notExpected, actual)` | de twee waarden verschillen |
| | `Assert.AreEqual(expected, actual, 0.01)` | twee kommagetallen minder dan 0.01 verschillen |
| Identiteit | `Assert.AreSame(expected, actual)` | beide variabelen naar **hetzelfde object** verwijzen |
| | `Assert.AreNotSame(notExpected, actual)` | het om twee verschillende objecten gaat |
| Voorwaarde | `Assert.IsTrue(condition)` / `Assert.IsFalse(condition)` | de voorwaarde `true` / `false` is |
| | `Assert.IsNull(value)` / `Assert.IsNotNull(value)` | de waarde `null` / niet `null` is |
| Type | `Assert.IsInstanceOfType(value, typeof(Course))` | het object van dat type is |
| Exception | `Assert.Throws<DivideByZeroException>(() => ...)` | de code een exception van dat type werpt (zie [Exception testing](./10-exception-testing.md)) |
| Altijd falen | `Assert.Fail("message")` | nooit: de test faalt altijd |

Voor strings en collecties zijn er aparte klassen, bijvoorbeeld `StringAssert.Contains(text, "abc")` en `CollectionAssert.Contains(list, item)`.

:::warning Volgorde: eerst verwacht, dan echt
Bij `Assert.AreEqual` komt de **verwachte** waarde eerst en het **echte** resultaat tweede. Draai je ze om, dan werkt de test nog altijd, maar de foutmelding ("Expected: 0, Actual: 5") klopt niet meer en zet je op het verkeerde been.
:::

#### AreEqual of AreSame?

```csharp
Calculator calculator1 = new Calculator();
Calculator calculator2 = calculator1;
Calculator calculator3 = new Calculator();

Assert.AreSame(calculator1, calculator2);     // passes: same object
Assert.AreNotSame(calculator1, calculator3);  // passes: two different objects
```

`AreEqual` gebruikt de methode `Equals` van het object. `AreSame` kijkt of het om **hetzelfde object** in het geheugen gaat (zie [H3 Geheugenmanagement](../h13-geheugenmanagement-bij-klassen.md)).
