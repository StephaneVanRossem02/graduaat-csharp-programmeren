# TestInitialize en DataRows

#### TestInitialize

In de verschillende testen moeten we steeds opnieuw een instantie maken van de `Calculator`-klasse. Dat kunnen we beter één keer apart doen in een initialisatiemethode met het attribuut `[TestInitialize]`. Die methode wordt **vóór elke test** opnieuw uitgevoerd, zodat elke test met een nieuwe, propere `Calculator` begint.

Bovenaan de klasse `CalculatorTest` plaatsen we de initialisatiecode die dan zal gelden voor alle onderstaande testmethodes:

```csharp
namespace UnitTesting
{
    [TestClass]
    public class CalculatorTest
    {
        Calculator calculator;
        [TestInitialize]
        public void ArrangeTests()
        {
            calculator = new Calculator();
        }
        [TestMethod]
        public void SumTest()
        {
            // ARRANGE
            int a = 2;
            int b = 3;
            int expected = 5;
            // ACT
            int result = calculator.Sum(a, b);
            // ASSERT
            Assert.AreEqual(expected, result);
        }
    }
}
```

#### DataRows

We kunnen met één testmethode verschillende waarden testen door er een `DataTestMethod` van te maken en DataRows samen te stellen. De testmethode moet wel parameters hebben dan. 

Maak volgende methode:

```csharp
    [DataTestMethod]
    [DataRow(2)]
    [DataRow(5)]
    [DataRow(6)]
    [DataRow(8)]
    public void EvenTestTrueRow(int number)
    {
        // ARRANGE: gebeurt in TestInitialize en DataRow

        // ACT
        bool result = calculator.Even(number);
        // ASSERT
        Assert.IsTrue(result);
    }
```

:::info `[DataTestMethod]` of `[TestMethod]`?
In recente versies van MSTest mag je ook gewoon `[TestMethod]` gebruiken boven een methode met `[DataRow]`s. `[DataTestMethod]` werkt nog, maar is niet meer nodig.
:::

Er staat één oneven getal tussen de datarows; dus dit geeft:

![](/img/img-3248.png)

#### Ook het verwachte resultaat in de DataRow

Een `DataRow` kan meerdere waarden bevatten, in dezelfde volgorde als de parameters. Zet je ook het **verwachte resultaat** erin, dan test je in één testmethode zowel even als oneven getallen, en ook randgevallen zoals 0 en negatieve getallen:

```csharp
    [DataTestMethod]
    [DataRow(2, true)]
    [DataRow(7, false)]
    [DataRow(0, true)]
    [DataRow(-3, false)]
    public void EvenTest(int number, bool expected)
    {
        bool result = calculator.Even(number);
        Assert.AreEqual(expected, result);
    }
```