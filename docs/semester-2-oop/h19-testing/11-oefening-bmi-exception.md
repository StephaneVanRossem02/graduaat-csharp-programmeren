---
hide_table_of_contents: true
---

# Oefening BMI exception

Onze BMI-calculator is enkel bedoeld voor volwassenen. Vul de code van `BMICalculator` aan: is het gewicht **kleiner dan 30 kg**, dan werp je een `ArgumentOutOfRangeException`.

Maak dan 2 testmethodes:

* **`TestBMIOutOfRange`**: test de berekening van een BMI met gewicht 20. Gebruik `Assert.Throws`.
* **`TestBMIOutOfRangeTryCatch`**: test hetzelfde, maar nu met `try` - `catch` en `Assert.Fail`.

Werken beide testen? Verander dan even het gewicht in 70 en controleer dat beide testen **falen**. Zo weet je zeker dat ze echt iets testen.
