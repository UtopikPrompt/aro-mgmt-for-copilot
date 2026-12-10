function initializeCapabilityDisclosure(disclosureButtons, vscode) {
  const savedState = vscode.getState() ?? {};
  const hasSavedState = Array.isArray(savedState.expandedCapabilityProviders);
  const expandedProviders = new Set(
    hasSavedState
      ? savedState.expandedCapabilityProviders
      : [...disclosureButtons].map((button) => button.dataset.providerDisclosure),
  );

  for (const button of disclosureButtons) {
    const provider = button.dataset.providerDisclosure;
    const group = button.closest(".capability-provider");
    const modelList = group?.querySelector(".capability-model-list");
    if (!provider || !modelList) continue;

    const setExpanded = (expanded) => {
      button.setAttribute("aria-expanded", String(expanded));
      modelList.hidden = !expanded;
    };
    setExpanded(expandedProviders.has(provider));

    button.addEventListener("click", () => {
      const expanded = button.getAttribute("aria-expanded") !== "true";
      setExpanded(expanded);
      if (expanded) expandedProviders.add(provider);
      else expandedProviders.delete(provider);
      vscode.setState({
        ...(vscode.getState() ?? {}),
        expandedCapabilityProviders: [...expandedProviders],
      });
    });
  }
}

module.exports = { initializeCapabilityDisclosure };
