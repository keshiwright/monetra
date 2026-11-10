import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import HomePage from "../../src/app/page";

test("the landing page renders the app heading", () => {
  const markup = renderToStaticMarkup(<HomePage />);

  expect(markup).toMatch(/<h1\b[^>]*>Universal Budgeting<\/h1>/);
});
