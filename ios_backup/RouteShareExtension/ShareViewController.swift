//
//  ShareViewController.swift
//  RouteShareExtension
//
//  Share Extension for Rout app - automatically processes images and opens main app
//

import UIKit
import UniformTypeIdentifiers
import MobileCoreServices

class ShareViewController: UIViewController {

    // App Group identifier – must match main app + extension entitlements
    private let appGroupIdentifier = "group.com.fifty.rout"
    private let sharedImagesDirectory = "SharedImages"

    // MARK: - Lifecycle

    override func viewDidLoad() {
        super.viewDidLoad()
        print("[ShareExtension] ShareViewController viewDidLoad")

        // We don't need any visible UI
        view.isHidden = true
    }
    
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        
        // Automatically process the image as soon as the extension appears
        processAndOpenImage()
    }
    
    // MARK: - Image Processing
    
    private func processAndOpenImage() {
        guard let extensionContext = self.extensionContext else {
            completeRequest()
            return
        }
        
        // Find the first image attachment
        guard let inputItems = extensionContext.inputItems as? [NSExtensionItem] else {
            completeRequest()
            return
        }
        
        // Search for image in input items
        for item in inputItems {
            if let attachments = item.attachments {
                for attachment in attachments {
                    if attachment.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                        // Found an image - load and process it
                        loadAndProcessImage(attachment: attachment, extensionContext: extensionContext)
                        return
                    }
                }
            }
        }
        
        // No image found - complete gracefully
        completeRequest()
    }
    
    private func loadAndProcessImage(attachment: NSItemProvider, extensionContext: NSExtensionContext) {
        // Load the image
        attachment.loadItem(forTypeIdentifier: UTType.image.identifier, options: nil) { [weak self] (item, error) in
            guard let self = self else {
                extensionContext.completeRequest(returningItems: nil, completionHandler: nil)
                return
            }
            
            if let error = error {
                print("[ShareExtension] Error loading image: \(error.localizedDescription)")
                self.completeRequest()
                return
            }
            
            // Handle different image types
            var imageData: Data?
            
            if let image = item as? UIImage {
                // UIImage provided directly
                imageData = image.jpegData(compressionQuality: 0.9)
            } else if let url = item as? URL {
                // URL to image file
                do {
                    imageData = try Data(contentsOf: url)
                } catch {
                    print("[ShareExtension] Error reading image from URL: \(error.localizedDescription)")
                    self.completeRequest()
                    return
                }
            } else if let data = item as? Data {
                // Raw image data
                imageData = data
            }
            
            guard let imageData = imageData else {
                print("[ShareExtension] Could not extract image data")
                self.completeRequest()
                return
            }
            
            // Save image to shared container
            guard let imageId = self.saveImageToSharedContainer(imageData: imageData) else {
                print("[ShareExtension] Failed to save image to shared container")
                self.completeRequest()
                return
            }
            
            print("[ShareExtension] Successfully saved image with ID: \(imageId)")
            
            // Build URL to open main app
            let urlString = "rout://import-shared-image?imageId=\(imageId)"
            guard let url = URL(string: urlString) else {
                print("[ShareExtension] Failed to create URL")
                self.completeRequest()
                return
            }
            
            // Open the main app with the URL
            extensionContext.open(url) { [weak self] (success) in
                if success {
                    print("[ShareExtension] Successfully opened main app with URL: \(urlString)")
                } else {
                    print("[ShareExtension] Failed to open main app")
                }
                // Complete the request regardless of success
                self?.completeRequest()
            }
        }
    }
    
    private func saveImageToSharedContainer(imageData: Data) -> String? {
        guard let containerURL = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupIdentifier) else {
            print("[ShareExtension] Failed to get container URL for app group: \(appGroupIdentifier)")
            return nil
        }
        
        // Create shared images directory if it doesn't exist
        let sharedImagesURL = containerURL.appendingPathComponent(sharedImagesDirectory)
        do {
            try FileManager.default.createDirectory(at: sharedImagesURL, withIntermediateDirectories: true, attributes: nil)
        } catch {
            print("[ShareExtension] Error creating shared images directory: \(error.localizedDescription)")
            return nil
        }
        
        // Generate unique image ID
        let imageId = UUID().uuidString
        let imageURL = sharedImagesURL.appendingPathComponent("\(imageId).jpg")
        
        // Save image data
        do {
            try imageData.write(to: imageURL)
            print("[ShareExtension] Saved image to: \(imageURL.path)")
            return imageId
        } catch {
            print("[ShareExtension] Error saving image: \(error.localizedDescription)")
            return nil
        }
    }
    
    private func completeRequest() {
        guard let extensionContext = self.extensionContext else {
            return
        }
        extensionContext.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
