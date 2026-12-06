# Oefening BMI

#### Controle op berekening BMI 

* Maak een nieuwe methode in de klasse `Calculator`: **`BMICalculator`**. Deze heeft 2 parameters (`weight` in kg en `height` in meter) en geeft het BMI terug als `double`: gewicht / lengte².
* Maak in de testklasse een `DataTestMethod` **`TestBMICorrect`** met 3 parameters: het gewicht, de lengte en het **verwachte BMI**. Voeg 3 `DataRows` toe, bijvoorbeeld `[DataRow(70, 1.75, 22.86)]`. Test de werking van de methode `BMICalculator` met de gepaste `Assert`-methode.

:::warning Reken het verwachte resultaat niet uit met dezelfde formule
Schrijf in je test niet `double expected = weight / (height * height);`. Dan gebruik je dezelfde formule als in `BMICalculator`: zit daar een fout in, dan zit die fout ook in je test en slaagt hij toch. Reken het verwachte BMI zelf uit (rekenmachine of een BMI-calculator online) en zet het in de `DataRow`.
:::

:::tip Kommagetallen vergelijken
Een `double` is zelden exact: 70 / (1.75 * 1.75) geeft 22.857142857142858. Vergelijk daarom met een **marge** (delta): `Assert.AreEqual(expected, result, 0.01);` slaagt als het verschil kleiner is dan 0.01.
:::

#### Controle op beoordeling BMI

* Maak een `enum` **`BMICategory`** met de waarden `Underweight`, `HealthyWeight` en `Overweight`.
* Maak een nieuwe methode in de klasse `Calculator`: **`BMIRange`**. Deze heeft als parameter een bmi en geeft een `BMICategory` terug:\
  minder dan 18.5 : Underweight\
  van 18.5 tot minder dan 30: HealthyWeight\
  30 of meer: Overweight
* Maak 3 testmethoden (`[TestMethod]`) zonder parameter:\
  \- **`TestBMIUnderweight`**: deze test een BMI van 16\
  \- **`TestBMIHealthyWeight`**: deze test een BMI van 23\
  \- **`TestBMIOverweight`**: deze test een BMI van 32\
   