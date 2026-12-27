defmodule LiveViewOracleWeb.FormsValidationLive do
  use LiveViewOracleWeb, :live_view

  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     assign(socket,
       connection: connection_state(socket),
       name: "",
       email: "",
       name_error: "",
       email_error: "",
       status: "idle",
       saved_summary: "none"
     )}
  end

  @impl true
  def handle_event("validate", %{"profile" => profile_params}, socket) do
    {:noreply, apply_validation(socket, profile_params, "validated")}
  end

  @impl true
  def handle_event("recover", %{"profile" => profile_params}, socket) do
    {:noreply, apply_validation(socket, profile_params, "recovered")}
  end

  @impl true
  def handle_event("save", %{"profile" => profile_params}, socket) do
    name = Map.get(profile_params, "name", "")
    email = Map.get(profile_params, "email", "")
    errors = validate_profile(name, email)

    if errors == [] do
      {:noreply,
       assign(socket,
         name: name,
         email: email,
         name_error: "",
         email_error: "",
         status: "saved",
         saved_summary: "#{name} <#{email}>"
       )}
    else
      {:noreply,
       assign(socket,
         name: name,
         email: email,
         name_error: Keyword.get(errors, :name, ""),
         email_error: Keyword.get(errors, :email, ""),
         status: "invalid-submit"
       )}
    end
  end

  defp apply_validation(socket, profile_params, prefix) do
    name = Map.get(profile_params, "name", "")
    email = Map.get(profile_params, "email", "")
    errors = validate_profile(name, email)
    form = to_form(profile_params, as: :profile, errors: errors)

    name_error =
      if used_input?(form[:name]), do: Keyword.get(errors, :name, ""), else: ""

    email_error =
      if used_input?(form[:email]), do: Keyword.get(errors, :email, ""), else: ""

    assign(socket,
      name: name,
      email: email,
      name_error: name_error,
      email_error: email_error,
      status: "#{prefix}:#{name}"
    )
  end

  defp validate_profile(name, email) do
    errors = []

    errors =
      if String.length(String.trim(name)) < 2 do
        Keyword.put(errors, :name, "must be at least 2 characters")
      else
        errors
      end

    if String.contains?(email, "@") do
      errors
    else
      Keyword.put(errors, :email, "must be a valid email")
    end
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main id="oracle-root" data-capability-id="forms.validation-and-recovery">
      <h1>Forms validation and recovery</h1>
      <p id="connection-state">{@connection}</p>
      <p id="form-status" data-oracle-state="status">{@status}</p>
      <p id="saved-summary" data-oracle-state="savedSummary">{@saved_summary}</p>
      <form id="profile-form" phx-change="validate" phx-auto-recover="recover" phx-submit="save">
        <label for="profile-name">Name</label>
        <input id="profile-name" type="text" name="profile[name]" value={@name} />
        <span id="error-name" data-oracle-state="nameError">{@name_error}</span>
        <label for="profile-email">Email</label>
        <input id="profile-email" type="email" name="profile[email]" value={@email} />
        <span id="error-email" data-oracle-state="emailError">{@email_error}</span>
        <button id="save-profile" type="submit">Save</button>
      </form>
    </main>
    """
  end

  defp connection_state(socket) do
    if connected?(socket), do: "connected", else: "disconnected"
  end
end
