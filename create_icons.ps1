# PowerShell script to create basic PNG icon files for the SafeLink Scanner extension

Add-Type -AssemblyName System.Drawing

function Create-Icon {
    param(
        [int]$Size,
        [string]$FilePath
    )
    
    # Create bitmap
    $bitmap = New-Object System.Drawing.Bitmap($Size, $Size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    
    # Set high quality rendering
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias
    
    # Create brushes and pens
    $greenBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(76, 175, 80))
    $darkGreenPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(46, 125, 50), [Math]::Max(1, $Size / 48))
    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    
    # Clear background (transparent)
    $graphics.Clear([System.Drawing.Color]::Transparent)
    
    # Calculate shield coordinates
    $centerX = $Size / 2
    $centerY = $Size / 2
    
    # Create shield path
    $shieldPoints = @(
        [System.Drawing.Point]::new($centerX, $Size * 0.1),
        [System.Drawing.Point]::new($Size * 0.2, $Size * 0.3),
        [System.Drawing.Point]::new($Size * 0.2, $Size * 0.6),
        [System.Drawing.Point]::new($centerX, $Size * 0.9),
        [System.Drawing.Point]::new($Size * 0.8, $Size * 0.6),
        [System.Drawing.Point]::new($Size * 0.8, $Size * 0.3)
    )
    
    # Draw shield
    $graphics.FillPolygon($greenBrush, $shieldPoints)
    $graphics.DrawPolygon($darkGreenPen, $shieldPoints)
    
    # Add checkmark or simple indicator
    if ($Size -ge 32) {
        # Draw checkmark for larger icons
        $whitePen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, [Math]::Max(2, $Size / 24))
        $whitePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
        $whitePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
        
        $graphics.DrawLine($whitePen, $Size * 0.35, $Size * 0.5, $Size * 0.45, $Size * 0.6)
        $graphics.DrawLine($whitePen, $Size * 0.45, $Size * 0.6, $Size * 0.65, $Size * 0.4)
        
        $whitePen.Dispose()
    } else {
        # Simple white dot for small icons
        $dotSize = [Math]::Max(4, $Size / 8)
        $graphics.FillEllipse($whiteBrush, $centerX - $dotSize/2, $centerY - $dotSize/2, $dotSize, $dotSize)
    }
    
    # Save as PNG
    $bitmap.Save($FilePath, [System.Drawing.Imaging.ImageFormat]::Png)
    
    # Cleanup
    $graphics.Dispose()
    $bitmap.Dispose()
    $greenBrush.Dispose()
    $darkGreenPen.Dispose()
    $whiteBrush.Dispose()
    
    Write-Host "Created: $FilePath ($Size x $Size)"
}

# Create icons directory if it doesn't exist
if (!(Test-Path "icons")) {
    New-Item -ItemType Directory -Path "icons"
}

# Create all required icon sizes
Create-Icon -Size 16 -FilePath "icons\icon-16.png"
Create-Icon -Size 32 -FilePath "icons\icon-32.png"
Create-Icon -Size 48 -FilePath "icons\icon-48.png"
Create-Icon -Size 128 -FilePath "icons\icon-128.png"

Write-Host "`nAll icon files created successfully!"
Write-Host "You can now load the extension in Chrome."