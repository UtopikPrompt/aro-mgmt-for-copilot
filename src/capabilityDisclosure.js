function initializeCapabilityDisclosure(disclosureButtons, vscode) {
  const savedState = vscode.getState() ?? {};
  const expandedProviders = new Set(
    Array.isArray(savedState.expandedCapabilityProviders)
      ? savedState.expandedCapabilityProviders
      : [],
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
