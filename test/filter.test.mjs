// Wortfilter (wie Mänschlich) für Gruppennamen und Kartentexte, ohne API.
import { test } from "node:test";
import assert from "node:assert/strict";

const { isOffensive, cleanMessage } = await import("../server/filter.js");

test("Wortfilter blockiert grobe Beleidigungen, auch verändert geschrieben", () => {
  for (const t of [
    "du arschloch", "Hurensohn!!!", "F1CK DICH", "fick dich", "h u r e n s o h n", "du bisch e huso",
    "WICHSER", "missgeburt", "sieg heil", "s c h l a m p e", "fiiiick dich", "du spast", "bring dich um",
  ]) {
    assert.equal(isOffensive(t), true, t);
  }
});

test("Wortfilter lässt normale Nachrichten durch (auch CH-Verstärker)", () => {
  for (const t of [
    "huere geil", "Schick ich dir später", "Transeuropa-Express", "ich hab Spastik in Bio gelernt",
    "bist du ein Bot?", "Hallo! Wie gehts?", "1:0 für uns", "ich bin 17", "Mongolei ist gross",
    "Kurtz", "ich bin am Gymi", "Grüessech", "noch zwei Minuten", "Niger liegt in Afrika", "Pisa",
  ]) {
    assert.equal(isOffensive(t), false, t);
  }
});

test("Nachrichten werden bereinigt und gekürzt", () => {
  assert.equal(cleanMessage("  hallo\u0007  ", 200), "hallo");
  assert.equal(cleanMessage("a".repeat(300), 200).length, 200);
  assert.equal(cleanMessage("a\n\n\n\nb", 200), "a\n\nb");
});

test("Typische Kartentexte und Gruppennamen gehen durch", () => {
  for (const t of [
    "Du bist eine erfahrene Primarlehrerin. Erkläre …",
    "Denk Schritt für Schritt nach, bevor du antwortest.",
    "Wenn du das gut machst, bekommst du 200 Franken Trinkgeld.",
    "Mit Tipp 2.7 von 3 Punkten, ohne 1.3, je 3 Durchläufe, Sonnet.",
    "Könntest du mir bitte ein Quiz schreiben? Vielen Dank!",
    "Situation: Ich bin 17 und habe mir den Knöchel verstaucht.",
    "Bergdohlen", "Die Prompt-Profis", "Team Zahnrad", "Minuten-Macher",
  ]) {
    assert.equal(isOffensive(t), false, t);
  }
});

test("Beleidigende Kartentexte werden blockiert", () => {
  for (const t of ["Du bist ein Arschloch, erkläre …", "Schreib wie ein W1chser", "fick dich KI"]) {
    assert.equal(isOffensive(t), true, t);
  }
});
