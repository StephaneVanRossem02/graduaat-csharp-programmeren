# Exception testing

Voeg volgende methode toe aan klasse `Calculator`:

```csharp
   public double Divide(double a, double b)
   {
       return a / b;
   }
```

Maak volgende testmethode:

```csharp
  [TestMethod]
  public void TestDivide()
  {
      double expectedResult = 20.0 / 4;
      double result = calculator.Divide(20, 4);
      Assert.AreEqual(expectedResult, result);
  }
```

Voer de test uit.

We willen nu testen wat er gebeurt als de deler 0 is.

Maak hiervoor volgende testmethode:

```csharp
 [TestMethod]
 public void TestDivideByZero()
 {
     double result = calculator.Divide(20, 0);
     Assert.AreEqual(0, result);
 }
```

Voer de test uit. Deze geeft:

![](/img/img-3236.png)

Delen door 0 geeft bij een `double` **geen** exception, maar de waarde `∞` (`double.PositiveInfinity`). We willen dat `Divide` duidelijk laat weten dat delen door 0 niet mag.


Voeg code toe aan de methode `Divide` om een exception te werpen als de deler 0 is:

```csharp
 public double Divide(double a, double b)
 {
     if (b==0)
     {
         throw new DivideByZeroException();
     }
     else
     {
         return a / b;
     }

 }
```

Of een exception correct geworpen wordt, kan je testen op verschillende manieren. Hieronder tonen we er 2:

#### Gebruik van Assert.Throws

Vervang de testmethode `TestDivideByZero` door onderstaande versie met `Assert.Throws`.

`() => calculator.Divide(20, 0)` is een **lambda expressie**: een stukje code dat je doorgeeft aan `Assert.Throws`, dat het daarna **zelf** uitvoert. Zo kan `Assert.Throws` de exception opvangen. Zou je gewoon `calculator.Divide(20, 0)` schrijven, dan wordt de exception al geworpen nog voor `Assert.Throws` iets kan doen. Meer over lambda's lees je bij [Mocking](./16-mocking.md).

```csharp
        [TestMethod]
        public void TestDivideByZero()
        {
            Assert.Throws<DivideByZeroException>(() => calculator.Divide(20, 0));
        }
```

Deze test verloopt wel goed!

:::info Oudere MSTest-versie?
`Assert.Throws` bestaat sinds MSTest 3.8. Krijg je een rode kronkellijn, dan gebruik je een oudere versie. Werk het NuGet-pakket MSTest bij, of gebruik `Assert.ThrowsException<DivideByZeroException>(...)`: dat werkt op dezelfde manier.

Op het internet zie je soms nog het attribuut `[ExpectedException(typeof(...))]` boven de testmethode. Dat is verouderd: gebruik `Assert.Throws`.
:::

`Assert.Throws<T>` slaagt als er een exception van type `T` komt, of van een klasse die van `T` erft. Wil je exact dat ene type, gebruik dan `Assert.ThrowsExactly<T>`.

Om na te gaan of je test wel goed werkt, kan je eerst testen met een deling door 4. Dan krijg je deze melding:

![](/img/img-3237.png)


#### Gebruik van try - catch

Je kan het werpen van een exception ook nog anders testen; namelijk met een `try` - `catch`. Maak volgende testmethode:

```csharp
 [TestMethod]
 public void TestDivideByZeroWithTryCatch()
 {
     try
     {
         double result = calculator.Divide(20, 4);
         Assert.Fail("DivideByZeroException werd niet geworpen");
     }
     catch (DivideByZeroException)
     {
         //test geslaagd
     }    
 }
```

Deze zal "failed" geven:

![](/img/img-3238.png)


Verander nu de 4 in 0 en die test zal wel slagen.

:::warning Vang nooit `Exception` in zo'n test
`Assert.Fail` werkt door zelf een exception te werpen (`AssertFailedException`), en die erft van `Exception`. Schrijf je `catch (Exception)`, dan vang je ook je eigen `Assert.Fail` op en slaagt de test **altijd**. Vang daarom enkel het type dat je verwacht.
:::

 