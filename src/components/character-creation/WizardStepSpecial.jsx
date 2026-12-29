import './WizardStepSpecial.css';

import PreviewToggle from '../common/PreviewToggle.jsx';

function WizardStepSpecial({ stepNumber, formData, onArrayFieldChange }) {
  // Normalize special actions to ensure they're objects with name/description/details
  const normalizedActions = (formData.specialActions || []).map(action => 
    typeof action === 'string' ? { name: action, description: '', details: null } : action
  );
  
  // Track form fields as part of formData to persist across renders
  const newActionName = formData.newSpecialAction?.name || '';
  const newActionDescription = formData.newSpecialAction?.description || '';
  const newActionDetails = formData.newSpecialAction?.details || '';
  
  // Update function for form fields
  const updateNewActionField = (field, value) => {
    onArrayFieldChange('newSpecialAction', { ...formData.newSpecialAction, [field]: value });
  };

  const addAction = () => {
    if (newActionName.trim()) {
      const newAction = {
        name: newActionName.trim(),
        description: newActionDescription.trim(),
        details: newActionDetails.trim() || null
      };
      
      // Append the new action to the list (name presence is the only gate
      // above); there is intentionally NO duplicate-name check here —
      // records the unimplemented intent honestly (was a lying comment).
      const existingActions = formData.specialActions || [];
      const updatedActions = [...existingActions, newAction];
      
      onArrayFieldChange('specialActions', updatedActions);
      // Clear the form fields
      onArrayFieldChange('newSpecialAction', {});
    }
  };

  const removeAction = (normalizedIndex) => {
    // Remove from normalized array, then pass original to parent
    const updatedNormalized = normalizedActions.filter((_, i) => i !== normalizedIndex);
    onArrayFieldChange('specialActions', updatedNormalized);
  };

  return (
    <div className="wizard-step wizard-step-special">
      <h2>Step {stepNumber}: Special Actions</h2>
      
      {/* Add new action form */}
      <div className="form-group">
        <label>Add New Action</label>
        <input
          type="text"
          value={newActionName}
          onChange={(e) => updateNewActionField('name', e.target.value)}
          placeholder="Action name (required)"
          className="wizard-input"
        />
        <PreviewToggle
          value={newActionDescription}
          onChange={(value) => updateNewActionField('description', value)}
          placeholder="Description"
          rows={2}
        />
        <PreviewToggle
          value={newActionDetails}
          onChange={(value) => updateNewActionField('details', value)}
          placeholder="Additional details (optional)"
          rows={2}
        />
        <button type="button" onClick={addAction} className="btn btn-primary">
          Add Action
        </button>
      </div>

      {/* List of existing actions */}
      {normalizedActions && normalizedActions.length > 0 ? (
        <div className="form-group">
          <label>Custom Special Actions</label>
          <ul className="special-action-list">
            {normalizedActions.map((action, index) => (
              <li key={index} className="special-action-item">
                <div className="special-action-row">
                  <strong>{action.name}</strong>
                  <button 
                    type="button" 
                    onClick={() => removeAction(index)}
                    className="btn btn-danger action-remove-btn"
                  >
                    Remove
                  </button>
                </div>
                {action.description && (
                  <p className="special-action-description">{action.description}</p>
                )}
                {action.details && (
                  <p className="special-action-details">{action.details}</p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}


    </div>
  );
}

export default WizardStepSpecial;
